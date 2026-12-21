// The agent: it reads a step the student wrote, proposes a formalisation, calls
// the exact engine and the Lean kernel as tools, reads the kernel's answer and
// repairs the formalisation when it is the formalisation (not the maths) that
// is wrong. The kernel is the judge; the model only proposes.

import { buildLeanFile } from '../lean/codegen.js';
import { checkExact } from '../engine/steps.js';
import { parseStep } from '../engine/parse.js';

const parses = (text) => {
  try { parseStep(text); return true; } catch { return false; }
};

const SYSTEM = `Sos el formalizador de Pizarra, una pizarra para Análisis Matemático I.
Recibís un paso escrito por un alumno, en castellano o en notación suelta, y devolvés SOLO un objeto JSON:
{"paso": "<el paso en notación canónica>", "tipo": "identity|equation|derivative|integral|limit", "notas": "<una frase corta en castellano>"}
Reglas:
- La variable es x. "sobre", "dividido por" y "entre" son división. "por" es multiplicación.
- "límite cuando x tiende a 2 de ..." se escribe "lim x->2 ..."; "derivada de ..." se escribe "d/dx ..."; "integral de ..." se escribe "int ... dx".
- Potencias con ^. Paréntesis explícitos cuando hacen falta.
- Nunca cambies los números ni el sentido del paso: si el alumno escribió algo falso, el paso canónico tiene que seguir siendo falso.
- Si el paso ya está en notación canónica, devolvé exactamente el mismo texto en "paso". Nunca devuelvas "N/A" ni dejes "paso" vacío.
- No agregues explicaciones fuera del JSON.

Ejemplos:
Alumno: "el limite cuando equis tiende a 2 de equis al cuadrado menos 4 sobre equis menos 2 es igual a 4"
{"paso": "lim x->2 (x^2-4)/(x-2) = 4", "tipo": "limit", "notas": "Límite de un cociente con indeterminación 0/0."}

Alumno: "la derivada de equis al cubo menos tres equis al cuadrado mas dos equis es tres equis al cuadrado menos seis equis mas dos"
{"paso": "d/dx (x^3-3x^2+2x) = 3x^2-6x+2", "tipo": "derivative", "notas": "Derivada de un polinomio."}

Alumno: "dos equis mas tres igual a siete"
{"paso": "2x+3 = 7", "tipo": "equation", "notas": "Ecuación lineal."}`;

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


// --- tool calling ---------------------------------------------------------
// The model chooses what to run. The tools run here, in the page: the exact
// engine is local and free, the kernel is the expensive one that decides.
export const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'check_exact',
      description: 'El motor exacto compara el paso con el anterior. Instantáneo, sin red, no cubre todo.',
      parameters: {
        type: 'object',
        properties: { step: { type: 'string' }, prev: { type: 'string' } },
        required: ['step'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_kernel',
      description: 'El kernel de Lean verifica el teorema del paso. Tarda segundos y es el único que puede dar un veredicto definitivo.',
      parameters: {
        type: 'object',
        properties: { step: { type: 'string' }, prev: { type: 'string' } },
        required: ['step'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'compare_steps',
      description: 'Solo dice si el paso arranca donde terminó el anterior. No decide si el paso es correcto: para eso están check_exact y check_kernel.',
      parameters: {
        type: 'object',
        properties: { step: { type: 'string' }, prev: { type: 'string' } },
        required: ['step', 'prev'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'rules',
      description: 'Qué cubre cada capa: qué sabe hacer el motor exacto y qué puede probar el kernel.',
      parameters: { type: 'object', properties: { tema: { type: 'string' } }, required: [] },
    },
  },
];

const RULES = {
  motor: 'El motor exacto compara igualdades como funciones racionales, deriva polinomios, comprueba primitivas derivando el resultado, calcula límites por sustitución y cancelación, y resuelve ecuaciones lineales. No conoce seno, coseno, logaritmos ni raíces.',
  kernel: 'El kernel de Lean 4 prueba identidades y ecuaciones sobre listas de coeficientes enteros, con decide y omega. No conoce análisis: ni límites formales, ni derivadas de trascendentes, ni épsilon-delta.',
};

// compare_steps stays out of the list the model sees: it never decides anything
// and the model kept choosing it instead of a checker.
const TOOLS_FOR_MODEL = TOOLS.filter((t) => t.function.name !== 'compare_steps');

async function askModelTools(messages, fetchImpl, choice = 'auto') {
  const res = await fetchImpl('/api/agent', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages, tools: TOOLS_FOR_MODEL, tool_choice: choice }),
  });
  if (!res.ok) throw new Error(`el modelo respondió ${res.status}`);
  return res.json();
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

  // What the student actually wrote is what gets judged. If the exact engine can
  // already tell that the step is false, no later repair may turn it green: the
  // repair may fix the notation, never the maths.
  const originalExact = checkExact(step, prev);
  const definite = originalExact.ok === false && originalExact.kind !== 'unsupported';

  try {
    const text = await askModel([
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Paso del alumno: ${step}\nPaso anterior: ${prev || '(ninguno)'}` },
    ], fetchImpl);
    proposal = parseJson(text);
    const looksEmpty = !proposal?.paso || /^(n\/?a|none|null|-)$/i.test(String(proposal.paso).trim());
    if (looksEmpty) {
      proposal = null;
      log({ tool: 'formalizar', ok: true, detail: 'el paso ya está en notación canónica' });
    } else if (proposal?.paso && !parses(proposal.paso)) {
      log({ tool: 'formalizar', ok: false, detail: `la formalización no se puede leer: ${proposal.paso}` });
      const retry = await askModel([
        { role: 'system', content: SYSTEM },
        { role: 'user', content: `Paso del alumno: ${step}\nEscribí el paso canónico con esta notación exacta: lim x->2 (x^2-4)/(x-2) = 4, d/dx (x^3) = 3x^2, int (x) dx = x^2/2+C, 2x+3 = 7. Solo JSON.` },
      ], fetchImpl).catch(() => '');
      const second = parseJson(retry);
      if (second?.paso && parses(second.paso)) proposal = second;
    }
    if (proposal) {
      const usable = Boolean(proposal.paso && parses(proposal.paso));
      log({ tool: 'formalizar', ok: usable, detail: usable ? proposal.paso : String(proposal.paso || '').slice(0, 200) });
      if (usable) candidate = proposal.paso;
    }
  } catch (err) {
    // A failed call is a decision the product makes, not an exception on screen.
    log({ tool: 'formalizar', ok: false, detail: 'el modelo no respondió; el paso se verifica igual' });
  }

  let exact = checkExact(candidate, prev);
  log({ tool: 'motor exacto', ok: exact.ok, detail: exact.message });
  // The engine answers in a millisecond and the kernel can take a minute on a
  // cold browser, so its verdict is painted as soon as it exists.
  emit('exact', { ok: exact.ok, kind: exact.kind, message: exact.message, domain: exact.domain || [] });
  if (!exact.ok && exact.kind === 'unsupported') {
    exact = checkExact(step, prev);
    emit('exact', { ok: exact.ok, kind: exact.kind, message: exact.message, domain: exact.domain || [] });
    if (exact.ok || exact.kind !== 'unsupported') candidate = step;
  }

  let lean = null;
  let attempts = 0;
  for (;;) {
    attempts++;
    // The previous step is the hypothesis of the theorem, so it has to be in
    // the file: built alone, every equation step looks like the first one.
    const built = buildLeanFile(prev ? [prev, candidate] : [candidate], { mode });
    const entry = built.steps[built.steps.length - 1];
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
        const repairedExact = checkExact(repaired.paso, prev);
        if (definite && repairedExact.ok) {
          log({ tool: 'reintento', ok: false, detail: 'la reparación cambiaría el sentido del paso: se mantiene el rechazo' });
          break;
        }
        proposal = repaired;
        candidate = repaired.paso;
        log({ tool: 'reintento', ok: true, detail: candidate });
        exact = checkExact(candidate, prev);
        continue;
      }
    } catch { /* keep the first verdict */ }
    break;
  }

  let verdict = lean?.ok === true ? 'verificado' : lean?.ok === false ? 'rechazado' : exact.ok ? 'exacto' : 'sin verificar';
  // The engine could not read what the student wrote, so what the kernel checked
  // is the model's formalisation. If that formalisation is a different step, a
  // green card would be a verdict on a step the student never wrote.
  const rewritten = originalExact.kind === 'unsupported' && proposal?.paso && proposal.paso !== step;
  if (rewritten && (verdict === 'verificado' || verdict === 'exacto')) {
    verdict = 'ilegible';
    log({ tool: 'guardia', ok: false, detail: 'no pude leer el paso: lo que verifiqué es otra cosa' });
  }
  if (definite && (verdict === 'verificado' || verdict === 'exacto')) {
    // The kernel may have accepted a repaired formalisation of a step that is
    // false as written. The student hears about their own step.
    verdict = 'rechazado';
    log({ tool: 'guardia', ok: false, detail: 'el paso escrito es falso: no se puede verificar una versión corregida' });
  }
  const usableProposal = proposal?.paso && parses(proposal.paso) ? proposal : null;
  const explanation = buildExplanation({ verdict, exact: definite && verdict === 'rechazado' ? originalExact : exact, lean, candidate, proposal: usableProposal });
  emit('done', { verdict });
  return { verdict, candidate, exact, originalExact, lean, proposal, explanation, trace, attempts };
}

function buildExplanation({ verdict, exact, lean, candidate, proposal }) {
  const parts = [];
  if (proposal?.notas) parts.push(proposal.notas);
  if (verdict === 'verificado') parts.push('El kernel de Lean aceptó el paso.');
  else if (verdict === 'rechazado') {
    if (exact.ok === false && exact.kind !== 'unsupported') parts.push(`${exact.message.charAt(0).toUpperCase()}${exact.message.slice(1)}.`);
    // When the step does not follow from the previous one, Lean is not the reason.
    if (exact.kind !== 'discontinuo') parts.push(`Lean no lo acepta${lean?.error ? `: ${lean.error}` : ''}.`);
  }
  else if (verdict === 'exacto') parts.push(`El motor exacto lo confirma (${exact.message}), pero este paso queda fuera de lo que Lean puede decidir acá.`);
  else if (verdict === 'ilegible') parts.push('No pude leer tu paso. Escribilo de nuevo, o corregí la versión que te muestro abajo.');
  else parts.push(lean?.note || exact.message || 'No pude verificarlo.');
  if (exact.domain?.length) parts.push(`Vale para x ≠ ${exact.domain.join(', ')}.`);
  if (candidate !== proposal?.paso && proposal?.paso && candidate === proposal.paso === false) parts.push(`Formalicé: ${proposal.paso}`);
  return parts.join(' ');
}

/**
 * The same verdict, but the model decides which checkers run. This is the
 * default path: `?agent=deterministic` restores the fixed pipeline above, which
 * also answers here whenever the model picks no tool or the call fails.
 */
export async function verifyStepWithTools({ step, prev = null, mode = 'auto', kernel, fetchImpl = fetch, onEvent = () => {} }) {
  const emit = (type, data) => onEvent({ type, ...data });
  const trace = [];
  const log = (entry) => { trace.push(entry); emit('tool', entry); };

  emit('start', { step });
  const messages = [
    {
      role: 'system',
      content: 'Sos el agente de Pizarra. Tenés herramientas para decidir si un paso de Análisis I se sostiene. compare_steps no decide nada: solo dice si el paso arranca donde terminó el anterior. Para un veredicto usá check_exact, y si querés el veredicto definitivo llamá a check_kernel. Nunca afirmes que un paso está bien sin una herramienta que lo haya comprobado. Si check_exact dice que el paso es correcto, llamá también a check_kernel: el veredicto que importa es el del kernel, y el motor exacto solo adelanta la respuesta. Cuando termines, contestá en castellano en una frase.',
    },
    {
      role: 'user',
      content: `Paso del alumno: ${step}\nPaso anterior: ${prev || '(ninguno)'}`,
    },
  ];

  const seenCalls = new Set();
  let exact = null;
  let lean = null;
  let checkedKernel = false;
  let checkedExact = false;

  for (let round = 0; round < 3; round++) {
    let answer;
    try {
      // On the first round the model must pick a tool; if it answers in prose,
      // it is asked once more with no room to dodge.
      answer = await askModelTools(messages, fetchImpl, round === 0 ? 'required' : 'auto');
      if (round === 0 && !(answer.tool_calls || []).length) {
        answer = await askModelTools(messages, fetchImpl, 'required');
      }
    } catch (err) {
      log({ tool: 'modelo', ok: false, detail: `sin modelo: ${err.message}` });
      break;
    }
    const calls = Array.isArray(answer.tool_calls) ? answer.tool_calls : [];
    if (!calls.length) break;
    // The model likes to ask the same question twice; one answer is enough.
    const fresh = calls.filter((call) => {
      const key = `${call.name || call.function?.name}:${JSON.stringify(call.arguments || call.function?.arguments || {})}`;
      if (seenCalls.has(key)) return false;
      seenCalls.add(key);
      return true;
    });
    if (!fresh.length) break;
    calls.length = 0;
    calls.push(...fresh);
    messages.push({ role: 'assistant', content: answer.text || '' });
    for (const call of calls) {
      const name = call.name || call.function?.name;
      const args = call.arguments || call.function?.arguments || {};
      log({ tool: `eligió ${name}`, ok: true, detail: JSON.stringify(args).slice(0, 120), chosen: true });
      let result = 'no disponible';
      if (name === 'check_exact') {
        exact = checkExact(args.step || step, args.prev ?? prev);
        checkedExact = true;
        log({ tool: 'motor exacto', ok: exact.ok, detail: exact.message });
        emit('exact', { ok: exact.ok, kind: exact.kind, message: exact.message, domain: exact.domain || [] });
        result = `${exact.ok ? 'ok' : 'no'} · ${exact.message}`;
      } else if (name === 'check_kernel') {
        const built = buildLeanFile(prev ? [prev, args.step || step] : [args.step || step], { mode });
        const entry = built.steps[built.steps.length - 1];
        if (!entry.theorems.length) {
          lean = { ok: null, note: entry.note || 'la capa Lean no cubre este paso' };
          log({ tool: 'kernel de Lean', ok: null, detail: lean.note });
          result = `la capa Lean no cubre este paso: ${lean.note}`;
        } else {
          try {
            const check = await kernel.check(built.code);
            const own = check.messages.filter((m) => m.severity === 'error' && m.line >= entry.line && m.line <= entry.line + entry.theorems.length - 1);
            lean = { ok: own.length === 0, theorem: entry.theorems.join('\n'), error: own[0]?.message || null };
            checkedKernel = true;
            log({ tool: 'kernel de Lean', ok: lean.ok, detail: lean.ok ? 'aceptado' : lean.error || 'rechazado' });
            result = lean.ok ? 'el kernel aceptó el paso' : `el kernel lo rechazó: ${lean.error || 'sin detalle'}`;
          } catch (err) {
            lean = { ok: null, note: `Lean no respondió: ${err.message}` };
            log({ tool: 'kernel de Lean', ok: null, detail: lean.note });
            result = lean.note;
          }
        }
      } else if (name === 'compare_steps') {
        const prevExact = args.prev ? checkExact(`${args.prev} = ${args.prev}`, null) : null;
        const joined = `${args.prev} → ${args.step}`;
        result = `el paso anterior termina en ${args.prev} y este empieza en ${args.step}: esto no dice si el paso es correcto, usá check_exact o check_kernel para el veredicto`;
        log({ tool: 'comparar pasos', ok: true, detail: joined });
      } else if (name === 'rules') {
        result = `${RULES.motor} ${RULES.kernel}`;
        log({ tool: 'tabla de reglas', ok: true, detail: 'consultada' });
      }
      messages.push({ role: 'tool', content: String(result) });
    }
  }

  // A green card always needs the kernel, so when the model stopped at the exact
  // engine the app asks the kernel itself. The trace says it was the rule, not
  // the model, that asked.
  if (checkedExact && exact?.ok && !checkedKernel) {
    const built = buildLeanFile(prev ? [prev, step] : [step], { mode });
    const entry = built.steps[built.steps.length - 1];
    if (entry.theorems.length) {
      try {
        const check = await kernel.check(built.code);
        const own = check.messages.filter((m) => m.severity === 'error' && m.line >= entry.line && m.line <= entry.line + entry.theorems.length - 1);
        lean = { ok: own.length === 0, theorem: entry.theorems.join('\n'), error: own[0]?.message || null };
        checkedKernel = true;
        log({ tool: 'kernel de Lean', ok: lean.ok, detail: `${lean.ok ? 'aceptado' : lean.error || 'rechazado'} · lo pide la regla del producto: el verde lo da el kernel` });
      } catch (err) {
        lean = { ok: null, note: `Lean no respondió: ${err.message}` };
        log({ tool: 'kernel de Lean', ok: null, detail: lean.note });
      }
    }
  }

  // If the model never got a checker to run, the deterministic pipeline answers.
  if (!checkedExact && !checkedKernel) {
    log({ tool: 'agente', ok: null, detail: 'el modelo no eligió ninguna herramienta: se verifica igual' });
    const fallback = await verifyStep({ step, prev, mode, kernel, fetchImpl, onEvent });
    return { ...fallback, trace: [...trace, ...fallback.trace], fallback: true };
  }
  // The exact engine deciding that a step does not follow is a verdict, not a
  // gap: the card must say so instead of falling back to "out of scope".
  const decidedReject = Boolean(exact && exact.ok === false && exact.kind !== 'unsupported');
  const verdict = lean?.ok === true ? 'verificado' : lean?.ok === false ? 'rechazado' : decidedReject ? 'rechazado' : exact?.ok ? 'exacto' : 'sin verificar';
  // The model's word alone never paints a card: the checks in the trace decide.
  const backed = (verdict === 'verificado' && checkedKernel) || (verdict === 'exacto' && checkedExact) || verdict === 'rechazado' || verdict === 'sin verificar';
  const finalVerdict = backed ? verdict : 'sin verificar';
  if (!backed) log({ tool: 'guardia', ok: false, detail: 'el modelo afirmó algo que la traza no respalda' });
  const explanation = lean?.ok === true
    ? 'El kernel de Lean aceptó el paso.'
    : lean?.ok === false
      ? `Lean no lo acepta${lean.error ? `: ${lean.error}` : ''}.`
      : exact?.ok
        ? `El motor exacto lo confirma (${exact.message}).`
        : decidedReject
          ? `${exact.message.charAt(0).toUpperCase()}${exact.message.slice(1)}.`
          : lean?.note || exact?.message || 'No pude verificarlo.';
  emit('done', { verdict: finalVerdict });
  return { verdict: finalVerdict, candidate: step, exact, originalExact: exact, lean, explanation, trace, attempts: 1 };
}
