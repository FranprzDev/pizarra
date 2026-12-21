# Zyrelyx — submission draft

Project: **Pizarra**, an autonomous agent that verifies calculus steps with Lean 4.

## The agent

Pizarra is an agent with a loop and three tools, not a chat wrapper:

1. **Formalise** — the model turns what the student typed into a canonical step.
2. **Check exactly** — the exact engine decides algebra, derivatives, primitives,
   limits and equation equivalence, and returns domain conditions.
3. **Check with the kernel** — the step is compiled into a Lean 4 theorem and the
   kernel decides it. The agent reads Lean's error message.

The loop: formalise → check → read the failure → repair the formalisation → check
again. Two rules make it safe to leave running:

- the model never decides correctness; the kernel does;
- if the exact engine already rejected the step as written, the repair may change
  the notation but the verdict stays rejected, so a false step can never be
  laundered into a green one.

## Architecture

- Canvas client: tldraw, step cards, dictation, agent panel.
- Exact engine: BigInt rationals and polynomials (no floats).
- Lean 4: prelude + codegen, one theorem per step, decided by the kernel.
- Cloudflare Worker: static assets, `/api/agent` proxying Workers AI through a
  binding (no key in the repo or the browser), and the Lean runtime served from
  the same origin with edge caching.
- CI: node tests for the engine and the codegen, plus a job that installs Lean and
  proves the generated theorems, including a false step that must be rejected.

## Autonomy

The agent runs without a human in the loop: it decides which tool to call, reads
the kernel's failure, and either repairs the formalisation or reports the step as
broken. It stops when the kernel accepts, when the repair would change the maths,
or after two attempts.
