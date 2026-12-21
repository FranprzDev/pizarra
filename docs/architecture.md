# Architecture

Pizarra checks a student's calculus step with two independent checkers and one language model. The model is not allowed to be the judge. This document explains how the pieces fit, what each one can decide, and what happens when one of them fails.

## What the system is

A student solves an Análisis Matemático I exercise by hand on a tldraw canvas. Each line of ink is rasterised and transcribed by a vision model, shown for the student to accept, and turned into a card chained below the previous one. Each step is then checked as it lands: first by an exact-arithmetic engine in the browser, then by the Lean 4 kernel running in a Web Worker. A second model call proposes the canonical form and explains the result. The kernel and the engine produce the verdicts.

## The constraint that shapes everything

An AI tutor that grades calculus is easy to build and dangerous to trust. Language models are fluent about mathematics and wrong often enough that a beginner cannot tell the difference. In this subject the wrong answer is quiet: a plausible derivative with one term off, a limit that skips a removable singularity, an "equivalent" equation that lost a root.

So the design starts from one rule: only the exact engine and the Lean kernel can produce a verdict. Everything the model does is either input normalization or explanation. Three consequences run through the codebase.

1. The product works with the model switched off. Verification is not gated on a model call.
2. Where a checker cannot decide a step, the interface says so. It does not degrade into the model's opinion.
3. The agent's useful work is moving steps inside the reach of a checker, not talking over the ones that are outside.

## Components

| Component | File | Runs | Responsibility |
| --- | --- | --- | --- |
| Canvas | `src/ui/App.jsx`, `src/ui/StepShape.jsx` | browser | tldraw board, the pen, one card per step, the composer, the panel with the trace |
| Ink reader | `worker/index.js` (`POST /api/recognize`) | Cloudflare, Workers AI | rasterises one line of strokes, transcribes it with a vision model, returns the step and a confidence |
| Exact engine | `src/engine/` | browser | parser, exact rationals, rational functions, per-step decisions, domain conditions |
| Lean layer | `src/lean/prelude.js`, `codegen.js`, `client.js`, `public/lean-worker.js` | browser, Web Worker | the `Pz` prelude, one theorem per step, the kernel boot, the compile, diagnostics mapped back |
| Dictation | `src/ui/dictation.js` | browser | Spanish speech to the parser's notation, deterministic, no model |
| Agent | `src/agent/agent.js` | browser | formalize, call both checkers, repair at most twice, explain |
| Board store | `localStorage` | browser | keeps the exercise across reloads |
| Worker | `worker/index.js` | Cloudflare | static assets, `POST /api/agent` on Workers AI, `/lean/*` runtime proxy with edge cache |

```
student
  │  writes a line by hand on the board (or types, or dictates)
  ▼
┌──────────────────────────────────────────────────────────────┐
│ ink → POST /api/recognize → vision model transcribes the line │
│ the student accepts it, and the ink becomes a card            │
└──────────────────────────────────────────────────────────────┘
  │
  ▼
┌──────────────────────────────────────────────────────────────┐
│ tldraw canvas: one card per step, chained, each with a mark  │
└──────────────────────────────────────────────────────────────┘
  │
  ▼
┌──────────────────────────────────────────────────────────────┐
│ agent loop (runs in the page)                                │
│ formalize → engine → kernel → repair → verdict → explain     │
└──────┬────────────────────────────────────────┬──────────────┘
       │ checkExact                             │ compile
       ▼                                        ▼
 exact engine, ~1 ms                   Lean 4 wasm32 in a Web Worker
 browser, no network                   runtime + Init snapshot, edge cached
       │                                        │
       └──────────────► verdict ◄───────────────┘
                          │
                          ▼
        verified · exact but outside Lean · rejected · unverified
```

The loop runs in the page, not on the server. The browser already holds the engine, the kernel and the student's steps; putting the loop next to them avoids a server round trip per keystroke. The Worker serves the bundle, forwards one model call to Workers AI, and proxies the Lean runtime from its own origin so the page can load it under cross-origin isolation.

## The loop, step by step

`verifyStep({ step, prev, mode, kernel, onEvent })` in `src/agent/agent.js`:

0. **Transcribe the ink.** Every 700 ms the page checks the board. Strokes that share a horizontal band are one line; a line is read only once the pen is up and the line has not changed for 1.2 s. The strokes are drawn onto a white canvas and posted as a PNG to `POST /api/recognize`, which asks a vision model to transcribe and nothing else: the instruction forbids solving, simplifying or adding steps, and unreadable parts must come back as `?` with low confidence. The transcription is shown for the student to accept or fix, and only then does the ink become a card.
1. **Formalize.** One model call with a system prompt that fixes the grammar and forbids changing the numbers or the meaning. The model answers JSON: `{ paso, tipo, notas }`. If the call fails, the loop records `sin modelo: <reason>` and continues with the raw text.
2. **Exact check.** `checkExact(candidate, prev)` returns `{ ok, kind, message, domain? }`, with `kind` one of `identity`, `equation`, `derivative`, `integral`, `limit`, `given`, `discontinuo`, `unsupported`. `discontinuo` is the useful one for a student: the step is true, but it does not start where the previous one ended, so the message says that instead of calling the step wrong. If the formalization is unsupported but the student's raw text is not, the loop falls back to the raw text.
3. **Kernel check.** `buildLeanFile([candidate], { mode })` produces the theorem for that step, with the previous step in scope for equation mode. `kernel.check(code)` compiles it in the worker and returns the diagnostics with line numbers.
4. **Repair.** If the kernel reports an error on this step's lines, the model gets the kernel's message and one more attempt, at most two in total. A repair replaces the formalization, never the student's text.
5. **Two guards, both about whose step is being judged.** If the exact engine already rejected what the student wrote with a definite verdict, a repair may change notation but not the relation, and the verdict stays rejected. Without that guard a wrong derivative could be repaired into a correct one and come back verified. And if the engine could not read the step at all, then whatever the kernel checked is the model's rewrite: a green card there would be a verdict on a step the student never wrote, so the verdict is `ilegible` and the trace says so.
6. **Verdict.** `verificado` when the kernel accepted it, `rechazado` when the kernel rejected it, `exacto` when the engine confirmed it but the step is outside Lean's reach, `ilegible` when the engine could not read the step and the kernel only checked the model's rewrite, `sin verificar` otherwise. Each comes with a sentence built from the checker's own message. The card labels use the student's words for the same states: `verificado por Lean`, `exacto`, `no se sostiene`, `no pude leer tu paso`, `fuera del alcance`, `sin verificar`.
7. **Trace.** Every step emits an event (`formalizar`, `motor exacto`, `kernel de Lean`, `reintento`, `verdict`), and the panel prints them in order. The theorem that was checked can be expanded under the card.

A real run of the last step of the linear exercise, `x = 2` after `2x = 4`:

```
formalizar      ✓  {"paso":"x = 2","tipo":"equation","notas":"divido por 2 a ambos lados"}
motor exacto    ✓  misma solución: x = 2
kernel de Lean  ✓  aceptado en 1 intento
verdict            El kernel de Lean aceptó el paso.
```

And a step that arrives as prose, where the formalization is what made it checkable:

```
formalizar      ✓  {"paso":"d/dx (x^3-3x^2) = 3x^2-6x","tipo":"derivative","notas":"derivo término a término"}
motor exacto    ✓  la derivada es 3*x^2-6*x
kernel de Lean  ✓  aceptado en 1 intento
verdict            El kernel de Lean aceptó el paso.
```

## Tools

| Tool | Implementation | Input | Output | Fails when |
| --- | --- | --- | --- | --- |
| `transcribir` | vision model, one completion | PNG of one handwritten line | `{ paso, confianza }` | no vision model available, unreadable line, image over 4 MB |
| `formalizar` | model, one completion | step, previous step | `{ paso, tipo, notas }` | no model, quota, non-JSON answer |
| `motor exacto` | `checkExact` | canonical step, previous step | `{ ok, kind, message, domain? }`, including `discontinuo` when the step does not follow from the previous one | the expression is outside the parser or the supported families |
| `kernel de Lean` | `buildLeanFile` + `LeanKernel.check` | one step, the previous step, mode | diagnostics with line numbers, the theorem, the statement, elapsed ms | the step produces no theorem, the kernel is not ready, the check exceeds three minutes |
| `reintento` | model, one completion | original step, proposal, kernel error | a new proposal | the second attempt also fails, or the guard rejects the change |

Every tool returns a reason, never just a boolean. The reason is what the model reads when it repairs and what the student reads when the loop stops.

The path that runs by default lets the model choose which tool to run (`check_exact`, `check_kernel`, `rules`) instead of following a fixed order: the trace names the tool it asked for and what came back. `?agent=deterministic` restores the fixed pipeline, and that same pipeline answers whenever the model picks no tool at all or the call fails, so the checkers keep working without a model. The rule holds on both paths: the kernel is the only tool that can return a verdict, and a green card always needs it.

## The kernel

The runtime is a wasm32 build of Lean 4, without Mathlib, served from the app's own origin under `/lean/cauli` and cached at the edge. The Worker proxies it from a public dataset because the upstream mirrors either send no CORS headers or redirect to a CDN that does not, and a page under cross-origin isolation cannot load the module from there.

Boot sequence, in `public/lean-worker.js` and `src/lean/client.js`:

1. The page creates a worker with the asset base.
2. The worker answers `worker_boot`; the page sends `start_worker`.
3. The worker loads `lean.js` and the module, then answers `worker_ready`.
4. The page sends `load_snapshot` for `init.snap`, and the worker streams it with progress.
5. On `snapshot_loaded` the kernel is ready. If the snapshot fails, the kernel still works: it falls back to importing Init the slow way, and the page says so.

A check posts `{ type: 'compile', code, path }`; the worker calls `lean_wasm_compile`, prints Lean's output, and answers `compile_result` with `success` and `elapsed`. The page parses `file:line:col: severity: message` rows and maps them back to the step that produced them. Checks run one at a time; a second request while one is running is rejected instead of queued.

The page is served with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless` (`public/_headers`), because the runtime needs `SharedArrayBuffer`.

## State

The state of an exercise is a list of steps, each with its text, status, the canonical form that was checked, the engine's kind and domain, the explanation, and the Lean result. It lives in React state in the page, the canvas mirrors it into shapes, and a slim copy is written to `localStorage` so a reload keeps the exercise. There is no database and no account.

That is a deliberate trade. It costs any view across devices or over time, and it buys nothing to migrate and no server-side record of a student's work. Clearing site data erases the exercise.

## Failure handling

| Failure | What the student sees | What the system does |
| --- | --- | --- |
| Vision model unavailable | `no pude leer el trazo` next to the line, the ink stays on the board | the student can type the step instead |
| Model unreachable, quota spent, or binding missing | the trace says `sin modelo: ...`, checks keep running | falls back to the raw step, no retries queued |
| Model answers prose instead of JSON | the raw step is checked | the proposal is discarded |
| Formalization unsupported by the engine | the raw step's verdict | retries the engine with the student's own text |
| Repair would change the meaning | the original rejection | the guard keeps the verdict, the trace says why |
| Repair loop does not converge | the checker's reason on that step | stops after two attempts |
| Kernel not ready, or the worker fails | `el kernel no arrancó` in the header | engine verdicts stay, a reload retries the boot |
| Snapshot fails to load | `Init sin snapshot: importando` | the kernel imports Init the slow way and keeps working |
| A check exceeds three minutes | `Lean tardó demasiado` | the pending check is cleared, the engine verdict is preserved |
| Step produces no theorem (quotient derivative, non-linear step) | the step is marked as outside Lean | the engine's verdict stands |
| Worker payload invalid (empty list, oversized message) | the model call fails cleanly | the loop treats it as no model |

The rule behind the table: a failure downgrades the explanation, never the verdict.

## Latency and cost

| Operation | Measured | Notes |
| --- | --- | --- |
| Exact engine, four built-in exercises | 0.1 ms to 1.9 ms per exercise | `node scripts/engine-smoke.mjs`, December 21, 2026 |
| `npm test` | 11 tests, about 110 ms | engine and codegen, no browser |
| Kernel boot | one download, then warm for the session | 100 MB module, 74 MB Init snapshot, 148 KB host script, all edge cached |
| Kernel single check | reported per check as `elapsed` | one at a time, three-minute ceiling |
| Model call | one completion per step, plus at most one repair | `temperature: 0`, `max_tokens: 400`, last 8 messages, 4000 chars each |

Cost at rest is zero: static assets and the Worker on the free tier, the Lean runtime proxied and cached at the edge, no database. The only metered part is Workers AI, and the product still verifies when the daily quota is gone.

## Why Lean at all, and why not Mathlib

The exact engine and the kernel share no code and no assumptions. When both accept a step, it has been checked twice by different means; when only the engine accepts it, the interface says so. That distinction is the product.

Mathlib would cover more mathematics and would multiply the download by an order of magnitude, which also kills the live demo. Instead the generated file defines integer-polynomial arithmetic in the `Pz` namespace and states each step as a theorem about it:

| Step | Theorem |
| --- | --- |
| Identity | `Pz.pmul <lhs.num> <rhs.den> = Pz.pmul <rhs.num> <lhs.den> := by decide` |
| Derivative | `Pz.pderiv <f> = <g> := by decide` |
| Primitive | `Pz.pderiv <F> = <f> := by decide` |
| Limit | two theorems: the body equals its reduced form, and evaluating that form at the point gives the claimed value |
| Linear equation step | `(x : Int) (h : <prev> = 0) : <cur> = 0 := by omega` |

What it cannot do, and the code says so per step: quotient-rule derivatives (the codegen refuses a non-constant denominator), limits at non-integer points, non-linear equation steps, and functions outside the polynomial and rational families.

## Security and privacy

- There is no model API key anywhere. The Worker uses the `AI` binding, so the credential never exists in the bundle, the repo or the client.
- `POST /api/agent` validates the payload: a non-empty list of at most 8 messages, each under 4000 characters, `max_tokens: 400`, `temperature: 0`. It does not rate limit per client yet, which is the main open hole, since the free quota is shared by every visitor.
- Handwriting leaves the device: a line of ink is sent as a PNG to the vision model to be transcribed. Typing keeps that line local until the step is formalised.
- Student step text is sent to the model on every check, by design: the model is the formalizer. The deterministic fallback keeps the checkers working when it is not.
- Dictation uses the browser's speech recognition, which in Chrome and Edge processes audio at the browser vendor. Typing needs no network.
- No accounts, no storage, no analytics on step content.
- The Lean runtime is proxied through the Worker and cached at the edge; no third-party script runs in the page.

## How to run and test

```
npm install
npm test              # 11 tests, engine and codegen, no browser
npm run test:lean     # generates the theorems and runs the real lean binary
npm run dev           # vite
npm run build && npx wrangler deploy
```

For the full system, a reviewer can check these by hand in a few minutes:

1. Open the limit exercise and press "verificar todo". All three steps pass, the last one reports the limit is 4, and the panel prints the tool calls.
2. Expand the theorem under a step. The kernel-checked statement is visible.
3. Change the derivative to `3x^2-6x+3`. The engine names the correct derivative, the kernel refuses the theorem, and the repair loop cannot save it.
4. Change `x = 2` to `x = 3`. The equation check says the solution changed, and `omega` refuses the step.
5. Add a step by dictation. The text lands in the composer and is checked like a typed one.
6. Break the model: block `/api/agent`. The checks keep working and the trace says `sin modelo`.
7. Watch the header while the page loads: `arrancando el kernel…` becomes `kernel listo`.

## Demo walkthrough

For the video, about two and a half minutes. Every shot is a real run.

1. **The problem, 15 s.** A general chatbot confidently returns a wrong derivative, then the same step on Pizarra is rejected with the reason. The contrast is the pitch.
2. **The canvas, 20 s.** Write the limit exercise line by line with the pen, each line read, typeset and marked as it lands, one wrong line in red with its reason.
3. **The trace, 20 s.** Open the panel and show the loop: formalize, exact engine, kernel, verdict. Open the theorem and show that the kernel is the one deciding.
4. **The kernel, 30 s.** The linear exercise: each step accepted by `omega`, the statement expanded. Say what `omega` is proving: the previous equation implies the next one.
5. **The honest edge, 20 s.** A quotient derivative or a `sin` step: marked as outside both checkers, with the engine's verdict standing. Say the sentence: where the kernel cannot reach, the tool says so.
6. **Dictation, 15 s.** Say a step in Spanish and watch it become a card.
7. **The fallback, 15 s.** Kill the model call and verify a step anyway. Verification does not depend on the model.
8. **Close, 10 s.** Repo, live URL, two checkers, one rule.
