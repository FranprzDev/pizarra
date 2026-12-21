# Pizarra

**Every step, checked.**

Pizarra is a canvas for a first calculus course. The student solves the exercise by hand, with the pen, and each line of ink is read, typeset and checked as it lands. Two things decide whether a step holds: an exact-arithmetic engine that answers in about a millisecond, and the real Lean 4 kernel running in a Web Worker. Language models read the handwriting and formalise the step. They never decide whether it is correct.

![Pizarra: every step, checked](assets/pizarra-cover.png)

[Demo, 2:22: the pen, a rejected step, the tool choice, and what the kernel actually proves](media/pizarra-demo-2min.mp4) - a real run of the deployed app, recorded with Playwright. [Short cut, 61 s](media/pizarra-demo.mp4) is the same app in less time.

Live app: https://pizarra.franutn23.workers.dev

## Why

Students check their work against the answer key. That tells them the answer was wrong, not which line broke, so they redo the whole exercise or ask for help with the wrong question. Teachers get the same gap at scale: they can grade the final answer, not every intermediate line.

An AI tutor fixes the wait and creates a worse problem. In calculus a wrong step is quiet: a derivative with one term off reads exactly like a correct one, and a beginner cannot tell a correct explanation from a fluent one. Pizarra takes the authority away from the model. A step is accepted because the kernel proved it, or because the exact engine recomputed both sides, and the interface says which one decided.

## How a step is checked

1. **Read the ink.** The strokes of one line are rasterised off the board and sent to a vision model on Workers AI, which only transcribes: `lim x->2 (x^2-4)/(x-2) = 4`, `d/dx (x^3-3x^2+2x) = 3x^2-6x+2`, `int (3x^2+2x) dx = x^3+x^2+C`, `2x+3 = 7`. The transcription is shown for the student to accept or fix, and the ink is replaced by the typeset card in the same place. The keyboard is the accessible fallback.
2. **Parse.** `src/engine/parse.js` reads what the student wrote: `lim x->2 (x^2-4)/(x-2) = 4`, `d/dx (x^3-3x^2+2x) = 3x^2-6x+2`, `int (3x^2+2x) dx = x^3+x^2+C`, `2x+3 = 7`.
3. **Decide exactly.** `src/engine/steps.js` works with BigInt rationals, never floats. Identities are compared as rational functions, derivatives are differentiated, primitives are checked by differentiating the answer, limits cancel `(x-a)` and substitute, equation steps must keep the same solution. Identity steps also report where the denominators vanish, so the app can say `vale para x ≠ 2` instead of pretending the equality is global.
4. **Compile to Lean.** `src/lean/codegen.js` turns the step into a theorem over integer polynomial lists, and `src/lean/prelude.js` gives Lean the operations to recompute with. The kernel evaluates the product, the derivative or the substitution itself and compares the result with the claim:

   ```lean
   theorem paso_2 : Pz.pmul [-4, 0, 1] [1] = Pz.pmul [2, 1] [-2, 1] := by decide
   ```

5. **The agent.** `src/agent/agent.js` asks the model to formalise the step, runs the exact engine and the kernel as tools, reads the kernel's own error message, and may retry the formalisation, never the maths. If the exact engine already rejected what the student wrote, the verdict stays rejected.

Every tool call is printed in a panel next to the canvas, and the theorem that was checked can be expanded under the step.

## What each layer can decide

| Step | Exact engine | Lean 4 kernel |
| --- | --- | --- |
| Polynomial and rational identities | yes | yes, `decide` over integer coefficient lists |
| `d/dx` of a polynomial | yes, symbolically | yes, the kernel recomputes `pderiv` |
| `int ... dx`, checked by differentiating the answer | yes | yes, the theorem is `pderiv F = f` |
| `lim x->a` of a rational function at an integer point | yes, cancelling `(x-a)` | yes: the function equals its reduced form, and the evaluation gives the target |
| Linear equation step, same solution as the previous one | yes | yes, `omega` with the previous equation as a hypothesis |
| Derivative of a quotient | no, not yet | no, not yet |
| `sin`, `ln`, `exp`, series, `sen x / x` at 0 | no | no |
| Non-linear equation step | no | no |

The last rows are the honest part. Where a checker cannot reach, the interface marks the step as out of reach, with the reason, and the agent is not allowed to fill the gap with a sentence.

### The prelude, in one paragraph

Lean core knows nothing about derivatives or limits. Instead of shipping Mathlib, the Lean file starts with a small prelude in the `Pz` namespace: dense integer coefficient lists with `trim`, `padd`, `pneg`, `psub`, `pmul`, `ppow`, `pderiv` and `peval`, each a plain structural recursion. The student's step becomes a theorem about those functions, and `decide` makes the kernel redo the arithmetic and compare. The same generated file is checked by real Lean in CI, so the browser and CI run the same theorems.

![Architecture: one loop, two checkers](assets/pizarra-architecture.png)

## The kernel in the browser

The runtime is a wasm32 build of Lean 4, without Mathlib, served from the app's own origin under `/lean/cauli-slim` and cached at the edge. Measured on a cold browser: 70 MB of wasm in 6 to 11 seconds, and the kernel is ready about a second after the assets are cached. It boots once in a Web Worker, loads a baked Init snapshot so the multi-minute `import Init` disappears, and then answers checks through `lean_wasm_compile`. Checks run one at a time, with a three-minute ceiling each. If the snapshot fails to load, the kernel still works: it falls back to importing Init the slow way.

The page sends `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless` (see `public/_headers`), which the runtime needs for `SharedArrayBuffer`.

## What the agent does

The agent has a small set of tools, and the model chooses which one to run: `check_exact` (the exact engine, instant), `check_kernel` (the Lean kernel, the only tool that can return a verdict) and `rules` (whether the step follows from the previous one). The trace prints the choice and the answer, so the orchestration is visible instead of being described.

1. One model call reads the step and returns JSON: the canonical step, its type, and one line of context. The prompt fixes the grammar and forbids changing the numbers or the meaning.
2. The model asks for a tool. The exact engine answers in about a millisecond; the kernel decides. If the engine cannot parse the formalisation, the loop falls back to the student's raw text, so a bad formalisation never hides a correct step.
3. If the kernel rejects the step, the model gets the kernel's message and at most two attempts to fix the formalisation. A repair never touches the student's text, and it cannot launder a wrong step: when the exact engine already rejected what the student wrote, the verdict stays rejected.
4. The result is one of five verdicts: verified by the kernel, exact by the engine but outside Lean's reach, rejected with the kernel's reason, illegible (the engine could not read the step and what the kernel checked was the model's rewrite, so no green card), or not verified.
5. With `?agent=deterministic`, or whenever the model asks for no tool or the call fails, a fixed pipeline runs the same checks in order. Verification does not depend on the model being alive.

The design and the failure paths are in [docs/architecture.md](docs/architecture.md).

## What you can try

The demo opens on a limit solved by factoring. Four exercises ship with it: the limit, `d/dx (x^3-3x^2+2x)`, `int (3x^2+2x) dx`, and `2x+3 = 7` solved step by step. Draw a line with the pen and it becomes a card that is checked on the spot; type in the composer if the pen is not an option, or dictate in Spanish. The board survives a reload.

Break one on purpose:

- Write `3x^2-6x+3` as the derivative: `la derivada da 3*x^2-6*x+2, no 3*x^2-6*x+3`.
- Change `x = 2` to `x = 3`: `no es equivalente: cambia la solución (2 vs 3)`.
- Write `lim x->2 (x+2) = 5`: `el límite da 4, no 5`.

The interface is in Spanish, because the course is. The verdicts are the engine's and the kernel's own messages.

## Verified results

```
npm test
```

11 tests pass on Node 22, in about 110 ms, with no browser and no Lean. CI runs them on every push, and a second job installs Lean with `elan` and kernel-checks the generated theorems for four fixtures, including a wrong step that the kernel must reject (`npm run test:lean`).

`scripts/engine-smoke.mjs` is a readable version of the same idea, one line per step:

```
node scripts/engine-smoke.mjs
```

Measured on December 21, 2026, against the engine in `src/engine/`:

| Exercise | Steps | Result | Time |
| --- | --- | --- | --- |
| Limit by factoring | 3 | all accepted, the last one reports the limit is 4 | 1.9 ms |
| Derivative of a polynomial | 1 | accepted, the derivative is recomputed | 0.4 ms |
| Primitive, checked backwards | 1 | accepted, differentiating the answer returns the integrand | 0.1 ms |
| Linear equation | 3 | the first step is the given, the next two keep the same solution | 0.1 ms |

Four wrong steps are rejected in the same run, each with the specific reason.

## Development

```bash
npm install
npm test              # exact engine and codegen, no Lean needed
npm run test:lean     # generates the theorems and runs the real lean binary
npm run dev           # canvas on http://localhost:5173
npm run build && npx wrangler deploy
```

`npm run test:lean` needs `lean` on PATH (`elan toolchain install stable`).

`wrangler.toml` serves `dist/` as static assets and binds Workers AI as `AI`. There is no API key anywhere: the binding is the credential, and nothing secret reaches the browser or the repo. Two routes spend quota: `POST /api/recognize` transcribes one handwritten line with a vision model, and `POST /api/agent` formalises a step with `@cf/meta/llama-3.3-70b-instruct-fp8-fast` at `temperature: 0` and `max_tokens: 400`. `GET /api/health` reports the model name.

## Layout

```
src/engine/        exact rationals, polynomials, parser, step decisions
src/lean/          Lean prelude, codegen, the kernel client
src/agent/         the formalise-check-repair loop
src/ui/            tldraw canvas, step cards, the pen, dictation, agent panel
public/            the Lean host worker, its assets, the response headers
worker/            Cloudflare Worker: static assets, the model proxy, the Lean runtime
test/              node --test suites
scripts/           engine smoke test, Lean fixture runner for CI
tools/             development and recording scripts, not part of the app
```

## Limits

- The course scope is Análisis Matemático I. Series, multivariable and proofs are out of scope.
- Quotient-rule derivatives, non-linear equation steps, and functions such as `sin`, `ln` and `exp` are outside both checkers, and the interface says so.
- Lean evaluates limits at integer points only.
- The kernel is heavy on a cold browser: a 70 MB WebAssembly module plus a 74 MB snapshot, cached at the edge and by the browser. The first load is the slow one; after that the kernel is ready in about a second. On a phone the engine is the whole product.
- The interface and the dictation grammar are Spanish only.
- Workers AI has a daily free quota and the route is not rate limited yet. When the quota runs out, the loop keeps checking and the explanations stop.
- No accounts and no server-side storage: the board is kept in the browser's localStorage, so a reload keeps the exercise and clearing site data erases it.
- Handwriting leaves the device: a line of ink is sent as an image to the vision model to be transcribed. Typing keeps that line local until the step is formalised.

## Credits

- Lean 4 compiled to WebAssembly: the wasm32 build without Mathlib, served from this origin.
- Canvas: tldraw.
- Model hosting: Cloudflare Workers AI.
- Hosting: Cloudflare Workers free tier.

## License

MIT.
