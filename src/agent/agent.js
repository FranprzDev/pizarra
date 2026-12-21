// The agent: it reads a step the student wrote, proposes a formalisation, calls
// the exact engine and the Lean kernel as tools, reads the kernel's answer and
// repairs the formalisation when it is the formalisation (not the maths) that
// is wrong. The kernel is the judge; the model only proposes.

import { buildLeanFile } from '../lean/codegen.js';
import { checkExact } from '../engine/steps.js';

const SYSTEM = `Sos el formalizador de Pizarra, una pizarra para Análisis Matemático I.
Recibís un paso escrito por un alumno, en castellano o en notación suelta, y devolvés SOLO un objeto JSON:
{"paso": "<el paso en notación canónica>", "tipo": "identity|equation|derivative|integral|limit", "notas": "<una frase corta en castellano>"}
Reglas:
- La variable es x. "sobre", "dividido por" y "entre" son división. "por" es multiplicación.
- "límite cuando x tiende a 2 de ..." se escribe "lim x->2 ..."; "derivada de ..." se escribe "d/dx ..."; "integral de ..." se escribe "int ... dx".
- Potencias con ^. Paréntesis explícitos cuando hacen falta.
- Nunca cambies los números ni el sentido del paso: si el alumno escribió algo falso, el paso canónico tiene que seguir siendo falso.
- Si el paso ya está en notación canónica, devolvelo igual.
- No agregues explicaciones fuera del JSON.`;

const REPAIR = `El kernel de Lean rechazó el paso formalizado. Reescribí la formalización sin cambiar el sentido matemático del paso original.
Devolvé SOLO el mismo objeto JSON.`;

function parseJson(text) {
  const match = /\{[\s\S]*\}/.exec(String(text || ''));
  if (!match) return null;
  try { return JSON.parse(match[0]); } catch { return null; }
}

async function askModel(messages, fetchImpl) {
  const res = await fetchImpl('/api/agent', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages }),
  });
  if (!res.ok) throw new Error(`el modelo respondió ${res.status}`);
  const data = await res.json();
  return data.text || '';
}

/**
 * Verify one step end to end.
 * Emits events so the UI can show the loop instead of a spinner.
 */
export async function verifyStep({ step, prev = null, mode = 'auto', kernel, fetchImpl = fetch, onEvent = () => {} }) {
  const emit = (type, data) => onEvent({ type, ...data });
  const trace = [];
  const log = (entry) => { trace.push(entry); emit('tool', entry); };

  emit('start', { step });
  let candidate = step;
  let proposal = null;

  try {
    const text = await askModel([
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Paso del alumno: ${step}\nPaso anterior: ${prev || '(ninguno)'}` },
    ], fetchImpl);
    proposal = parseJson(text);
    log({ tool: 'formalizar', ok: Boolean(proposal), detail: proposal?.paso || text.slice(0, 200) });
    if (proposal?.paso) candidate = proposal.paso;
  } catch (err) {
    log({ tool: 'formalizar', ok: false, detail: `sin modelo: ${err.message}` });
  }

  let exact = checkExact(candidate, prev);
  log({ tool: 'motor exacto', ok: exact.ok, detail: exact.message });
  if (!exact.ok && exact.kind === 'unsupported') {
    exact = checkExact(step, prev);
    if (exact.ok || exact.kind !== 'unsupported') candidate = step;
  }

  let lean = null;
  let attempts = 0;
  for (;;) {
    attempts++;
    const built = buildLeanFile([candidate], { mode });
    const entry = built.steps[0];
    if (!entry.theorems.length) {
      lean = { ok: null, note: entry.note || 'la capa Lean no cubre este paso', code: built.code, theorem: null };
      log({ tool: 'kernel de Lean', ok: null, detail: lean.note });
      break;
    }
    let result;
    try {
      result = await kernel.check(built.code);
    } catch (err) {
      lean = { ok: null, note: `Lean no respondió: ${err.message}`, code: built.code, theorem: entry.theorems.join('\n') };
      log({ tool: 'kernel de Lean', ok: null, detail: lean.note });
      break;
    }
    const errors = result.messages.filter((m) => m.severity === 'error');
    const firstLine = entry.line;
    const lastLine = entry.line + entry.theorems.length - 1;
    const own = errors.filter((m) => m.line >= firstLine && m.line <= lastLine);
    const ok = own.length === 0;
    lean = {
      ok,
      code: built.code,
      theorem: entry.theorems.join('\n'),
      statement: entry.statement,
      error: own[0]?.message || null,
    };
    log({ tool: 'kernel de Lean', ok, detail: ok ? `aceptado en ${attempts} intento${attempts > 1 ? 's' : ''}` : own[0]?.message || 'rechazado' });
    if (ok || attempts >= 2 || !proposal) break;

    // The formalisation may be the problem, not the maths: let the model retry.
    try {
      const text = await askModel([
        { role: 'system', content: SYSTEM },
        { role: 'user', content: `Paso del alumno: ${step}\nPaso anterior: ${prev || '(ninguno)'}` },
        { role: 'assistant', content: JSON.stringify(proposal) },
        { role: 'user', content: `${REPAIR}\nError del kernel: ${lean.error || 'rechazado'}` },
      ], fetchImpl);
      const repaired = parseJson(text);
      if (repaired?.paso && repaired.paso !== candidate) {
        proposal = repaired;
        candidate = repaired.paso;
        log({ tool: 'reintento', ok: true, detail: candidate });
        exact = checkExact(candidate, prev);
        continue;
      }
    } catch { /* keep the first verdict */ }
    break;
  }

  const verdict = lean?.ok === true ? 'verificado' : lean?.ok === false ? 'rechazado' : exact.ok ? 'exacto' : 'sin verificar';
  const explanation = buildExplanation({ verdict, exact, lean, candidate, proposal });
  emit('done', { verdict });
  return { verdict, candidate, exact, lean, proposal, explanation, trace, attempts };
}

function buildExplanation({ verdict, exact, lean, candidate, proposal }) {
  const parts = [];
  if (proposal?.notas) parts.push(proposal.notas);
  if (verdict === 'verificado') parts.push('El kernel de Lean aceptó el paso.');
  else if (verdict === 'rechazado') parts.push(`Lean no lo acepta: ${lean.error || 'el teorema no se sostiene'}.`);
  else if (verdict === 'exacto') parts.push(`El motor exacto lo confirma (${exact.message}), pero este paso queda fuera de lo que Lean puede decidir acá.`);
  else parts.push(lean?.note || exact.message || 'No pude verificarlo.');
  if (exact.domain?.length) parts.push(`Vale para x ≠ ${exact.domain.join(', ')}.`);
  if (candidate !== proposal?.paso && proposal?.paso) parts.push(`Formalicé: ${proposal.paso}`);
  return parts.join(' ');
}
