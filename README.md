# Pizarra

A canvas where a student solves an Análisis Matemático I exercise step by step.
Every step is compiled into a Lean 4 theorem and the kernel decides whether it
holds. When a step does not hold, the student sees which step broke and what the
kernel computed instead.

The model in the loop formalises what the student typed. It never decides whether
a step is correct: the kernel does.

- Live app: https://pizarra.franutn23.workers.dev
- The agent's model runs on Cloudflare Workers AI through a Worker binding, so
  there is no API key in this repository and none in the browser.

## Why

Students check their work by looking at the answer key. That tells them the answer
was wrong, not which line broke. Pizarra checks every line, so the feedback lands
where the mistake is. The check has to be exact: an LLM saying "looks right" is
worse than no feedback at all.

## How a step is checked

1. **Parse.** `src/engine/parse.js` reads what the student wrote:
   `lim x->2 (x^2-4)/(x-2) = 4`, `d/dx (x^3-3x^2+2x) = 3x^2-6x+2`,
   `int (3x^2+2x) dx = x^3+x^2+C`, `2x+3 = 7`.
2. **Decide exactly.** `src/engine/steps.js` works with BigInt rationals, never
   floats: identities are compared as rational functions, derivatives are
   differentiated, primitives are checked by differentiating the answer, limits
   cancel `(x-a)` and substitute, equation steps must keep the same solution.
   Identity steps also report the points where the denominators vanish, so the
   app can say "vale para x ≠ 2" instead of pretending the equality is global.
3. **Compile to Lean.** `src/lean/codegen.js` turns the step into a theorem over
   integer polynomial lists, and `src/lean/prelude.js` gives Lean the operations
   to recompute with. The kernel evaluates the product, the derivative or the
   substitution itself and compares the result with the claim:

   ```lean
   theorem paso_2 : Pz.pmul [-4, 0, 1] [1] = Pz.pmul [2, 1] [-2, 1] := by decide
   ```

4. **The agent.** `src/agent/agent.js` asks the model to formalise the step,
   runs the exact engine and the kernel as tools, reads the kernel's own error
   message, and may retry the *formalisation* — never the maths. If the exact
   engine already rejected what the student wrote, the verdict stays rejected.

## What the kernel can and cannot decide

| Step | Checked by | Note |
| --- | --- | --- |
| polynomial and rational identities | exact engine + kernel | `(x^2-4)/(x-2) = x+2`, with `x ≠ 2` reported |
| linear equations | exact engine + kernel (`omega`) | same-solution check plus a Lean proof from the previous line |
| derivatives of polynomials | exact engine + kernel | the kernel recomputes the derivative |
| primitives | exact engine + kernel | checked by differentiating the answer |
| limits of rational functions | exact engine + kernel | cancels `(x-a)`; the kernel checks the simplification and the substitution |
| `sin`, `ln`, `exp`, series, `sen x / x` at 0 | not covered | the app says so instead of guessing |

## Development

```bash
npm install
npm test          # exact engine and codegen, no Lean needed
npm run test:lean # generates the theorems and runs the real Lean binary
npm run dev       # canvas on http://localhost:5173
npm run build && npx wrangler deploy
```

`npm run test:lean` needs `lean` on PATH (`elan toolchain install stable`). CI
runs both jobs on every push, including a wrong step that must be rejected by
the kernel.

## Layout

```
src/engine/   exact rationals, polynomials, parser, step decisions
src/lean/     Lean prelude, codegen, browser kernel client
src/agent/    the formalise-check-repair loop
src/ui/       tldraw canvas, step cards, dictation, agent panel
worker/       Cloudflare Worker: static assets + model proxy
test/         node --test suites
scripts/      Lean fixture runner used by CI
```

## License

MIT.
