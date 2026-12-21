# Architecture

```
browser                                  Cloudflare
┌──────────────────────────────┐         ┌────────────────────────┐
│ tldraw canvas                │         │ Worker                 │
│  step cards (status, domain) │         │  /            assets   │
│                              │         │  /api/agent   Workers AI│
│ agent loop ──────────────┐   │  POST   │                        │
│   formalise              │   ├────────►│  (binding, no key)     │
│   exact engine (BigInt)  │   │         └────────────────────────┘
│   Lean kernel (WASM) ◄───┘   │
└──────────────────────────────┘
```

## The three layers

**1. The exact engine** (`src/engine/`) is the fast layer and the source of truth
for algebra. It represents expressions as rational functions over BigInt
polynomials, so `(x^2-4)/(x-2) = (x-2)(x+2)/(x-2)` is decided by cross
multiplication, not by sampling. It answers in microseconds and also produces
the domain conditions (`x ≠ 2`).

**2. The kernel** (`src/lean/`) is the layer nobody can argue with. The codegen
emits one theorem per step over `List Int` coefficient vectors; the prelude gives
Lean `padd`, `pmul`, `pderiv`, `peval` and `trim`. Lean recomputes the arithmetic
and `decide` closes the goal. If the step is false the theorem fails to prove and
Lean reports the line. The same generated file is checked by real Lean in CI, so
the browser and CI run the same theorems.

**3. The agent** (`src/agent/`) exists because students type Spanish, not Lean.
It turns "el límite cuando equis tiende a 2 de ..." into a canonical step, calls
the exact engine, calls the kernel, and reads the kernel's error to decide
whether the *formalisation* or the *step* was wrong. Two rules keep it honest:

- the model never decides correctness;
- if the exact engine already rejected the step as written, a repair may change
  the notation but the verdict stays rejected.

## Why the kernel runs in the browser

A server would need Mathlib or a native Lean binary, and every free host that can
run one now asks for a paid plan. Running Lean 4 compiled to WebAssembly keeps the
cost at zero and the exercise on the student's machine. The trade-off is the first
load: the runtime is large, so the app boots it in the background while the
student writes and keeps it warm for every later check.

## Failure modes we prefer to show

- A step outside the kernel's reach is reported as *fuera del alcance*, not as
  verified.
- A kernel that does not answer leaves the step unverified; it never falls back
  to "looks right".
- The domain of an identity is shown next to the step.
