# ForgeHacks December 2026 — submission draft

Track: **AI + Education**
Title: **Pizarra — every step checked by the Lean 4 kernel**

## Short description

Students solve Análisis I exercises on a canvas. An agent formalises each step they
write, and the Lean 4 kernel decides whether the step holds: if it does not, the
student sees which line broke and what the kernel computed instead.

## Problem and users

First-year calculus students check their work against the answer key. That tells
them the answer was wrong, not which line broke, so they redo the whole exercise
or ask for help with the wrong question. Teachers get the same gap at scale: they
can grade the final answer, not every intermediate line.

The users are students in a first calculus course and the teachers who grade them.
The exercise format — a chain of equalities that must each hold — is exactly what
a proof assistant can check.

## Technical approach

Three layers, each with a job:

1. **Exact engine** (`src/engine/`): BigInt rationals and polynomials, no floats.
   Identities are decided by cross multiplication, derivatives are differentiated,
   primitives are checked by differentiating the answer, limits cancel `(x-a)`,
   equation steps must keep the same solution. It also reports the domain
   (`x ≠ 2`), because an identity that only holds away from a point should say so.
2. **Lean 4 kernel** (`src/lean/`): every step is compiled into a theorem over
   integer coefficient lists; the prelude gives Lean `padd`, `pmul`, `pderiv`,
   `peval`, and the kernel recomputes the arithmetic and compares it with the
   claim. A false step fails to prove and Lean reports the line.
3. **Agent** (`src/agent/`): the model formalises what the student typed (Spanish,
   loose notation) and calls the exact engine and the kernel as tools. It reads the
   kernel's own error and may retry the formalisation, never the maths: if the
   exact engine already rejected the step as written, the verdict stays rejected.
   The model runs on Workers AI through a Worker binding, so there is no API key in
   the repo or in the browser.

## What was built during the event

The 18 December prototype was a list of text cards with an exact checker and a
"Lean" button that downloaded a 330 MB WebAssembly build and proved only linear
steps. During the event the project was rebuilt as a canvas app:

- tldraw canvas where each step is a card with its verdict and domain.
- Step compiler to Lean 4 theorems, with the prelude and the codegen in the repo.
- CI job that installs Lean 4 and asserts the kernel accepts true steps and
  rejects a false one.
- Agent loop with tools, kernel-error repair and the anti-laundering guard.
- Spanish dictation mapped deterministically to notation.
- Worker that serves the app, proxies the model and serves the Lean runtime.

## Impact

A student gets the error at the line where it happens, with the kernel's own
computation as evidence, and never a false "looks right". A teacher gets a
per-step record of where the class broke.
