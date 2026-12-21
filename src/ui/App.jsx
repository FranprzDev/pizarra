import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Tldraw, createShapeId } from 'tldraw';
import { StepShapeUtil } from './StepShape.jsx';
import { LeanKernel } from '../lean/client.js';
import { verifyStep, verifyStepWithTools } from '../agent/agent.js';
import { dictation } from './dictation.js';
import { EXERCISES } from './exercises.js';

const STEP_H = 128;
const STEP_TOP = 80;
const STEP_GAP = 44;

export function App() {
  const [exercise, setExercise] = useState(EXERCISES[0]);
  const [steps, setSteps] = useState([]);
  const [draft, setDraft] = useState('');
  const [selected, setSelected] = useState(null);
  const [events, setEvents] = useState([]);
  const [kernelState, setKernelState] = useState('cold');
  const [progress, setProgress] = useState(null);
  const [mic, setMic] = useState('off');
  const editorRef = useRef(null);
  const [editor, setEditor] = useState(null);
  const kernelRef = useRef(null);
  const runningRef = useRef(false);
  const stepsRef = useRef([]);
  const lastSelectedRef = useRef(null);
  const cameraSetRef = useRef(false);
  stepsRef.current = steps;

  const shapeUtils = useMemo(() => [StepShapeUtil], []);

  const loadExercise = useCallback((ex) => {
    setExercise(ex);
    setSelected(null);
    lastSelectedRef.current = null;
    cameraSetRef.current = false;
    try { editorRef.current?.selectNone(); } catch (e) { /* no editor yet */ }
    setEvents([]);
    setSteps(ex.steps.map((text, i) => ({ id: `step-${Date.now()}-${i}`, text, status: 'idle', detail: '', kind: '', domain: '' })));
  }, []);

  // Reloading the page should not lose the exercise the student is on.
  const STORE_KEY = 'pizarra.board.v1';
  const restoredRef = useRef(false);

  useEffect(() => {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { /* ignore */ }
    const exercise = (saved && EXERCISES.find((x) => x.id === saved.exerciseId)) || EXERCISES[0];
    restoredRef.current = true;
    setExercise(exercise);
    if (saved?.steps?.length) setSteps(saved.steps);
    else setSteps(exercise.steps.map((text, i) => ({ id: `step-${Date.now()}-${i}`, text, status: 'idle', detail: '', kind: '', domain: '' })));
  }, []);

  useEffect(() => {
    if (!restoredRef.current) return;
    const timer = setTimeout(() => {
      try {
        const slim = steps.map(({ id, text, status, detail, kind, domain, at, candidate }) => ({ id, text, status, detail, kind, domain, at, candidate }));
        localStorage.setItem(STORE_KEY, JSON.stringify({ exerciseId: exercise.id, steps: slim }));
      } catch (e) { /* storage full or blocked */ }
    }, 400);
    return () => clearTimeout(timer);
  }, [steps, exercise.id]);

  // Boot Lean in the background: the first check should not pay for the download.
  useEffect(() => {
    const kernel = new LeanKernel();
    kernelRef.current = kernel;
    setKernelState('booting');
    if (typeof window !== 'undefined' && /(^|[?&])dev=1(&|$)/.test(location.search)) window.__kernel = kernel;
    kernel.boot((p) => setProgress(p)).then(() => setKernelState('ready')).catch((err) => { if (typeof window !== 'undefined') window.__kernelError = String(err && err.message || err); setKernelState('failed'); });
    return () => { kernelRef.current?.destroy(); kernelRef.current = null; };
  }, []);

  // Mirror the steps into tldraw shapes, in a chain from top to bottom.
  useEffect(() => {
    if (!editor) return;
    steps.forEach((step, index) => {
      const id = createShapeId(step.id);
      const existing = editor.getShape(id);
      // Leave room for tldraw's own top-left toolbar: a card at y=0 sits under it.
      const y = step.at ? step.at.y : STEP_TOP + index * (STEP_H + STEP_GAP);
      const x = step.at ? step.at.x : 120;
      if (!existing) {
        editor.createShape({ id, type: 'step', x, y, props: { text: step.text, status: step.status, detail: step.detail, kind: step.kind, domain: step.domain } });
      } else {
        editor.updateShape({ id, type: 'step', props: { text: step.text, status: step.status, detail: step.detail, kind: step.kind, domain: step.domain } });
      }
    });
    // Cards from the previous exercise stay on the board otherwise.
    const keep = new Set(steps.map((step) => createShapeId(step.id)));
    for (const shape of editor.getCurrentPageShapes()) {
      if (shape.type === 'step' && !keep.has(shape.id)) editor.deleteShape(shape.id);
    }
    // tldraw fits the page to the viewport when the first shapes appear, which
    // shrinks the cards; put the camera back where the board is readable.
    if (!cameraSetRef.current && steps.length) {
      cameraSetRef.current = true;
      const fit = () => { try { editor.setCamera({ x: 0, y: 0, z: 0.9 }); } catch (e) { /* ignore */ } };
      fit();
      // tldraw fits the page once more after the shapes settle.
      setTimeout(fit, 400);
      setTimeout(fit, 1200);
    }
  }, [steps, editor]);

  const patch = (id, fields) => setSteps((all) => all.map((s) => (s.id === id ? { ...s, ...fields } : s)));

  const verify = useCallback(async (id) => {
    const all = stepsRef.current;
    const index = all.findIndex((s) => s.id === id);
    if (index < 0) return;
    const step = all[index];
    const prev = index > 0 ? all[index - 1].text : null;
    // Keep the poll's idea of the selection in step with this one: otherwise a
    // later deselect never reaches the component and the composer keeps
    // offering to update a card the student already left.
    setSelected(id);
    lastSelectedRef.current = id;
    patch(id, { status: 'running', detail: '', kind: '' });
    setEvents([]);
    try {
      // Tool calling is the default now; the deterministic pipeline stays as an
      // escape hatch (?agent=deterministic) and as the model's own fallback.
      const runner = /(^|[?&])agent=deterministic(&|$)/.test(location.search) ? verifyStep : verifyStepWithTools;
      const result = await runner({
        step: step.text,
        prev,
        mode: exercise.mode,
        kernel: kernelRef.current,
        onEvent: (event) => {
          // The engine's verdict lands long before the kernel's: paint it now.
          if (event.type === 'exact') {
            const kind = event.kind === 'discontinuo' ? 'discontinuo' : event.kind;
            patch(id, {
              status: kind === 'discontinuo' ? 'discontinuo' : event.ok ? 'exact' : 'fail',
              kind,
              detail: event.message,
              domain: event.domain?.length ? `vale para x ≠ ${event.domain.join(', ')}` : '',
            });
            return;
          }
          setEvents((all) => [...all, event]);
        },
      });
      // The first step of an exercise is the statement itself: nothing to prove,
      // and "fuera del alcance" would read as a failure.
      const isGiven = /primer paso: es el enunciado/.test(result.lean?.note || '');
      const jumps = result.originalExact?.kind === 'discontinuo';
      const status = isGiven ? 'given' : jumps ? 'discontinuo' : result.verdict === 'verificado' ? 'ok' : result.verdict === 'rechazado' ? 'fail' : result.verdict === 'exacto' ? 'exact' : result.verdict === 'ilegible' ? 'unreadable' : 'unsupported';
      patch(id, {
        status,
        kind: result.exact?.kind || '',
        detail: result.explanation,
        domain: result.exact?.domain?.length ? `vale para x ≠ ${result.exact.domain.join(', ')}` : '',
        lean: result.lean,
        candidate: result.candidate,
      });
      setEvents((all) => [...all, { type: 'verdict', verdict: result.verdict, explanation: result.explanation }]);
    } catch (err) {
      patch(id, { status: 'unsupported', detail: `error: ${err.message}` });
    }
  }, [exercise.mode]);

  const verifyAll = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    try {
      for (const step of steps) await verify(step.id);
    } finally {
      runningRef.current = false;
    }
  }, [steps, verify]);

  const addStep = () => {
    const text = draft.trim();
    if (!text) return;
    // A selected card is being rewritten: same id, verdict reset, checked again.
    if (selected && stepsRef.current.some((s) => s.id === selected)) {
      const id = selected;
      setSteps((all) => all.map((s) => (s.id === id ? { ...s, text, status: 'idle', detail: '', kind: '', domain: '', lean: null, candidate: null } : s)));
      setTimeout(() => verify(id), 60);
      return;
    }
    const id = `step-${Date.now()}`;
    setSteps((all) => [...all, { id, text, status: 'idle', detail: '', kind: '', domain: '' }]);
    setDraft('');
    setTimeout(() => verify(id), 50);
  };

  const toggleMic = async () => {
    if (mic === 'on') { dictation.stop(); setMic('off'); return; }
    const ok = await dictation.start({
      onText: (text) => setDraft(text),
      onError: (message) => setEvents((all) => [...all, { type: 'tool', tool: 'dictado', ok: false, detail: message }]),
    });
    setMic(ok ? 'on' : 'off');
  };

  // --- draw a step and have it read -----------------------------------------
  // The pen is the main path: the strokes are rasterised off the board and sent
  // to the vision model, which only transcribes. What it read is shown for the
  // student to accept or fix; the checkers run afterwards, as always.
  const [reading, setReading] = useState(null); // { paso, confianza, at } | { error }
  const readIdsRef = useRef('');
  const lastInkRef = useRef('');
  const lastInkAtRef = useRef(0);
  const [typing, setTyping] = useState(false); // the keyboard is the accessible fallback
  const busyRef = useRef(false);

  // tldraw's own SVG export returns null for these shapes, so the strokes are
  // drawn straight onto a white canvas from their segments.
  const rasterize = useCallback((shapes) => {
    const points = [];
    for (const shape of shapes) {
      for (const seg of shape.props.segments || []) {
        for (const p of seg.points || []) points.push({ x: shape.x + p.x, y: shape.y + p.y });
      }
    }
    if (!points.length) return null;
    const minX = Math.min(...points.map((p) => p.x));
    const maxX = Math.max(...points.map((p) => p.x));
    const minY = Math.min(...points.map((p) => p.y));
    const maxY = Math.max(...points.map((p) => p.y));
    const pad = 24;
    const width = Math.max(60, maxX - minX);
    const height = Math.max(60, maxY - minY);
    const scale = Math.min(3, 1200 / width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil((width + pad * 2) * scale);
    canvas.height = Math.ceil((height + pad * 2) * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = Math.max(3, 5 * scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const shape of shapes) {
      for (const seg of shape.props.segments || []) {
        const pts = seg.points || [];
        if (!pts.length) continue;
        ctx.beginPath();
        ctx.moveTo((shape.x + pts[0].x - minX + pad) * scale, (shape.y + pts[0].y - minY + pad) * scale);
        for (const p of pts.slice(1)) ctx.lineTo((shape.x + p.x - minX + pad) * scale, (shape.y + p.y - minY + pad) * scale);
        ctx.stroke();
      }
    }
    return canvas.toDataURL('image/png');
  }, []);

  useEffect(() => {
    if (!editor) return undefined;
    const timer = setInterval(async () => {
      if (busyRef.current) return;
      if (editor.inputs?.isPointing) return;
      const all = editor.getCurrentPageShapes().filter((s) => s.type === 'draw');
      if (!all.length) return;
      // Strokes that share a horizontal band are one line: two steps written one
      // under the other are read one at a time, each into its own card.
      const bands = [];
      for (const shape of all) {
        const b = editor.getShapePageBounds(shape.id);
        if (!b) continue;
        const band = bands.find((candidate) => b.y < candidate.bottom + 40 && b.y + b.h > candidate.top - 40);
        if (band) {
          band.shapes.push(shape);
          band.top = Math.min(band.top, b.y);
          band.bottom = Math.max(band.bottom, b.y + b.h);
        } else {
          bands.push({ shapes: [shape], top: b.y, bottom: b.y + b.h });
        }
      }
      bands.sort((a, b) => a.top - b.top);
      const strokes = bands[0]?.shapes || [];
      if (!strokes.length) return;
      if (strokes.some((shape) => shape.props?.isComplete === false)) return; // still drawing
      const signature = strokes.map((s) => s.id).join(',');
      if (signature === readIdsRef.current) return; // already read, waiting for the student
      // Wait until the student has stopped drawing: reading half a line gives
      // half a line back.
      if (signature !== lastInkRef.current) {
        lastInkRef.current = signature;
        lastInkAtRef.current = Date.now();
        return;
      }
      if (Date.now() - lastInkAtRef.current < 1200) return;
      busyRef.current = true;
      try {
        const image = rasterize(strokes);
        if (!image) return;
        setReading({ pending: true });
        const res = await fetch('/api/recognize', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ image }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        readIdsRef.current = signature;
        const bounds = strokes.map((shape) => editor.getShapePageBounds(shape.id)).filter(Boolean);
        const at = bounds.length
          ? { x: Math.min(...bounds.map((b) => b.x)), y: Math.min(...bounds.map((b) => b.y)) }
          : null;
        if (!data.paso) {
          setReading({ error: 'no pude leer el trazo', ids: strokes.map((s) => s.id) });
        } else {
          setReading({ paso: data.paso, confianza: data.confianza, at, ids: strokes.map((s) => s.id) });
        }
      } catch (err) {
        setReading({ error: `no pude leer el trazo: ${err.message}` });
      } finally {
        busyRef.current = false;
      }
    }, 700);
    return () => clearInterval(timer);
  }, [editor, rasterize]);

  const acceptReading = () => {
    if (!reading?.paso) return;
    const { paso: text, at, ids } = reading;
    setReading(null);
    readIdsRef.current = '';
    const id = `step-${Date.now()}`;
    setSteps((all) => [...all, { id, text, status: 'idle', detail: '', kind: '', domain: '', at }]);
    setTimeout(() => verify(id), 50);
    // The ink is replaced by the typeset card, in the same place on the board.
    // Only the ink that became this card is replaced; other lines stay.
    setTimeout(() => { for (const shapeId of ids || []) { try { editorRef.current?.deleteShape(shapeId); } catch (e) { /* gone */ } } }, 60);
  };

  const selectedStep = steps.find((s) => s.id === selected) || null;
  const lastVerdict = [...events].reverse().find((e) => e.type === 'verdict')?.verdict || null;
  const guardedKernel = lastVerdict === 'rechazado' && events.some((e) => e.tool === 'guardia');
  const givenStep = selectedStep?.status === 'given';

  return (
    <div className="app" style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      <header className="bar">
        <div className="brand">
          <span className="logo">Pizarra</span>
          <span className="tagline">cada paso, decidido por el kernel de Lean 4 o por el motor exacto</span>
        </div>
        <div className="controls">
          <select value={exercise.id} onChange={(e) => loadExercise(EXERCISES.find((x) => x.id === e.target.value))}>
            {EXERCISES.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
          </select>
          <button onClick={toggleMic} className={mic === 'on' ? 'on' : ''}>{mic === 'on' ? 'escuchando…' : 'dictar'}</button>
          <button onClick={() => setTyping((v) => !v)} title="escribir con teclado">{typing ? 'dibujar' : 'teclado'}</button>
          <button onClick={verifyAll} className="primary">verificar todo</button>
          <span className={`kernel ${kernelState}`}>
            {kernelState === 'ready' ? 'kernel listo' : kernelState === 'booting' ? (progress?.text ? `${progress.text} ${Math.round((progress.fraction || 0) * 100)}%` : 'arrancando el kernel…') : kernelState === 'failed' ? 'el kernel no arrancó' : 'kernel frío'}
          </span>
        </div>
      </header>

      <main className="stage" style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 380px', minHeight: 0 }}>
        <div className="canvas" style={{ position: 'relative', minHeight: 0 }}>
          <Tldraw
            shapeUtils={shapeUtils}
            onMount={(instance) => {
              editorRef.current = instance;
              // Handy for the take scripts; not exposed in production.
              if (typeof window !== 'undefined' && /(^|[?&])dev=1(&|$)/.test(location.search)) window.__pizarraEditor = instance;
              setEditor(instance);
              instance.setCamera({ x: 0, y: 0, z: 0.9 });
              // Selecting a card puts its step in the composer, so a card can be
              // rewritten and checked again without deleting it. Polled instead
              // of listening to the store: the selection lives in tldraw's
              // session scope and a listener there fires on every pointer move.
              const timer = setInterval(() => {
                const ids = instance.getSelectedShapeIds();
                const id = ids.length === 1 ? String(ids[0]).replace(/^shape:/, '') : null;
                if (id === lastSelectedRef.current) return;
                lastSelectedRef.current = id;
                setSelected(id);
                const step = id ? stepsRef.current.find((s) => s.id === id) : null;
                if (step) setDraft(step.text);
              }, 250);
              return () => clearInterval(timer);
            }}
          />
          {reading && (
            <div className="reading" style={{ position: 'absolute', left: 120, bottom: 84, right: 24, background: '#fff', border: '1px solid #d9dee6', borderRadius: 12, boxShadow: '0 6px 20px rgba(16,24,40,.12)', padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12, fontSize: 14 }}>
              {reading.pending ? (
                <span style={{ color: '#6b7280' }}>leyendo el trazo…</span>
              ) : reading.error ? (
                <>
                  <span style={{ color: '#b91c1c' }}>{reading.error}</span>
                  <button onClick={() => setReading(null)}>descartar</button>
                </>
              ) : (
                <>
                  <code style={{ fontSize: 18, fontWeight: 600 }}>{reading.paso}</code>
                  <span style={{ color: reading.confianza === 'alta' ? '#047857' : '#b45309' }}>{reading.confianza}</span>
                  <span style={{ flex: 1 }} />
                  <button className="primary" onClick={acceptReading}>verificar este paso</button>
                  <button onClick={() => { setDraft(reading.paso); setReading(null); }}>corregir</button>
                </>
              )}
            </div>
          )}
          {typing && (
          <div className="composer">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') addStep(); }}
              placeholder="Escribí el paso: lim x->2 (x^2-4)/(x-2) = 4"
              aria-label="nuevo paso"
            />
            <button onClick={addStep}>{selected ? 'actualizar' : 'agregar'}</button>
          </div>
          )}
        </div>

        <aside className="panel" style={{ borderLeft: '1px solid #e5e7eb', background: '#fff', padding: '14px 16px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="panel-head">
            <h2>Agente</h2>
            <span className="hint">{exercise.consigna}</span>
          </div>

          {selectedStep ? (
            <>
              <div className="step-summary">
                <code>{selectedStep.candidate || selectedStep.text}</code>
                {selectedStep.domain && <span className="domain">{selectedStep.domain}</span>}
              </div>
              <button className="primary wide" onClick={() => verify(selectedStep.id)}>verificar este paso con Lean</button>
            </>
          ) : (
            <p className="empty">Elegí un paso de la pizarra o agregá uno nuevo.</p>
          )}

          <ol className="trace">
            {events.map((event, i) => {
              // When the guard rejects the step, the kernel line cannot stay
              // green: it accepted the formalised version, not what the student
              // wrote. The trace has to tell the same story as the card.
              const shadowed = (guardedKernel && event.tool === 'kernel de Lean' && event.ok === true)
                || (givenStep && event.tool === 'formalizar' && event.ok === false);
              const ok = shadowed ? null : event.ok;
              const detail = shadowed
                ? 'aceptado sobre la versión formalizada, no sobre el paso escrito'
                : event.detail;
              return (
              <li key={i} className={`event ${event.type}`}>
                {event.type === 'tool' && (
                  <>
                    <span className="tool">{event.tool}</span>
                    <span className={ok === false ? 'bad' : ok === null ? 'muted' : 'good'}>
                      {ok === false ? '✗' : ok === null ? '·' : '✓'}
                    </span>
                    <span className="detail">{detail}</span>
                  </>
                )}
                {event.type === 'verdict' && <span className="verdict">{event.explanation}</span>}
                {event.type === 'start' && <span className="muted">verificando <code>{event.step}</code></span>}
              </li>
              );
            })}
          </ol>

          {selectedStep?.lean?.theorem && (
            <details className="theorem">
              <summary>ver el teorema que verificó el kernel</summary>
              <pre>{selectedStep.lean.theorem}</pre>
              {selectedStep.lean.statement && <p className="statement">{selectedStep.lean.statement}</p>}
            </details>
          )}
        </aside>
      </main>
    </div>
  );
}
