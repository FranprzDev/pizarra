# Devpost submission, Zyrelyx Global AI Hackathon

Deadline: December 31, 2026, 8:45 PM IST
Requirements covered: working build and live deployment, source code, technical walkthrough video, architecture and setup summary (this document, plus `docs/ARCHITECTURE.md`).

## One line

An agent that reads a handwritten calculus step, formalises it, and verifies it with two independent checkers, an exact-arithmetic engine and the Lean 4 kernel, and is not allowed to produce a verdict itself.

Live deployment: https://pizarra.franutn23.workers.dev
Repository: https://github.com/FranprzDev/pizarra
Walkthrough video: (link)

## What the system does

A student solves the exercise by hand on a tldraw canvas. Each line of ink is transcribed by a vision model, accepted by the student, and turned into a card; each card is then checked as it lands. The agent reads the step, proposes the canonical form, calls the exact engine, calls the Lean kernel, reads the diagnostics, repairs the formalization when it was the formalization that failed, and explains the outcome. The student sees a mark per step and the trace of the loop behind it.

The domain is deliberately narrow. Análisis Matemático I is the course where a wrong step is quiet: a derivative with one term off reads exactly like a correct one. That is where an AI tutor's fluency becomes a liability, and where this agent earns its keep.

## Why this is an agent and not a wrapper

**A loop with a stop condition.** `verifyStep` acts, reads a tool result, and acts again, and it stops on a verdict rather than on its own confidence: the kernel accepted, the kernel rejected, or two repair attempts are spent. Every branch is bounded.

**Real tools with real failure modes.** The agent calls the same functions the interface calls. `checkExact` answers in about a millisecond and can say "unsupported". `buildLeanFile` plus `LeanKernel.check` compiles a theorem in a Web Worker and returns diagnostics with line numbers and the compile time, or a note saying the step produced no theorem. Tools return reasons, not booleans, and the loop consumes the reasons.

**Guardrails that are architectural, not a prompt.** The model cannot mark a step correct, a repair cannot launder a wrong step into a verified one, and when the engine cannot read what the student wrote the verdict is `ilegible` instead of green, because a verdict on the model's rewrite would be a verdict on a step nobody wrote. The verdict is computed from the kernel's diagnostics and the engine's result, and the interface names which checker decided. A hallucinated theorem, a prompt injection inside a step, or a model outage changes the explanation and never the verdict.

**Graceful degradation.** With Workers AI unavailable or its daily quota spent, the loop records `sin modelo`, checks the raw step with both checkers and keeps working. Verification does not depend on the model being alive.

**Visible reasoning.** Every event of the loop (`formalizar`, `motor exacto`, `kernel de Lean`, `reintento`, `verdict`) is printed in a panel next to the canvas, with the theorem expandable under the step. Judges can watch the orchestration instead of trusting a description of it.

## Architecture summary

```
student → canvas step → agent loop → {exact engine | Lean 4 kernel} → verdict
                            ↑                     │
                            └──── reason ─────────┘
```

The loop runs in the page, next to the engine, the kernel and the student's steps, so a keystroke never becomes a server round trip. The Worker serves the bundle, exposes `POST /api/recognize` for the vision transcription and `POST /api/agent`, which forwards at most eight messages to Workers AI with `temperature: 0` and `max_tokens: 400`. The binding is the credential: there is no API key in the repo, in the bundle or in the browser.

Four decisions a judge may want to argue with:

1. **The loop is client-side.** It keeps the tools next to the data and the server stateless. The cost is that the server cannot audit the agent's reasoning.
2. **Two checkers instead of one.** The engine is fast and covers algebraic manipulation; the kernel is slow and independent, and it redoes the arithmetic itself. When both accept, the step was checked twice by different means. When only the engine accepts, the interface says so.
3. **Lean core with a custom prelude, not Mathlib.** The generated file defines integer-polynomial arithmetic in the `Pz` namespace and states each step as a theorem about it, closed by `decide` or `omega`. Mathlib would cover more and would multiply the browser download by an order of magnitude, which also kills the live demo.
4. **The model is the smallest part.** It reads messy input and writes sentences. If it is wrong, the checkers still decide; if it is absent, the product still verifies.

## Model and tool integration

One model, and a small fixed set of tools it can ask for: `check_exact` (the engine, instant), `check_kernel` (the only one that can return a verdict) and `rules` (whether the step follows from the previous one). The trace shows which tool the model asked for and what came back, so the choice is auditable rather than implicit. `?agent=deterministic` restores a fixed pipeline, and that same pipeline answers whenever the model picks no tool or the call fails, so the checkers keep working without a model. On a kernel rejection the model gets the kernel's message and at most one more attempt, and a repair cannot launder a wrong step: if the engine already rejected what the student wrote, the verdict stays rejected.

The model is `@cf/meta/llama-3.3-70b-instruct-fp8-fast` on Cloudflare Workers AI, called from the Worker with `temperature: 0`, `max_tokens: 400`, the last eight messages and a 4000-character cap per message. `GET /api/health` reports the model name.

## Error and edge-case handling

| Case | Behavior |
| --- | --- |
| Vision model unavailable | the line stays as ink with `no pude leer el trazo`, and the student can type it |
| Model down, quota spent, or binding missing | trace records `sin modelo`, both checkers keep running on the raw step |
| Model answers prose instead of JSON | the proposal is discarded, the raw step is checked |
| Formalization unsupported by the engine | the engine retries with the student's own text |
| Formalization never converges | loop stops after two attempts and reports the checker's reason |
| Step outside the engine's grammar | reported as unsupported, never guessed at |
| Step outside the Lean layer (quotient derivative, non-linear step) | marked as outside Lean, the engine verdict stands |
| Init snapshot fails to load | the kernel imports Init the slow way and keeps working |
| A single check exceeds three minutes | the pending check is cleared, the engine verdict is preserved |
| Worker payload invalid (empty list, oversized message) | the model call fails cleanly and the loop degrades |

The principle: a failure downgrades the explanation, never the verdict.

## What is novel

Most AI education tools add a tutor on top of a chat model. This one inverts the authority: the model is a translator between a student's handwriting and two formal checkers, and the interface is honest about which checker decided what. The interesting artifact is the boundary, drawn in the UI, between "the Lean kernel proved this" and "the exact engine computed this" and "nothing can decide this step yet". The agent's job is to move steps across that boundary, not to talk over it.

## Real-world utility and how it scales

The unit of value is a student's step, and the failure it prevents is a practiced mistake. At course level the same data answers a question a chat window cannot: which step breaks, for which exercise, across a class.

Cost scales because verification is static: the engine runs on the student's device, the kernel downloads once and stays warm, and the model is called only to read what was typed. A class of two hundred students costs the same in hosting as one, and the model bill tracks messy steps, not keystrokes. What a real deployment still needs is a teacher-facing view and a storage layer; both are additive and neither touches the verification path.

## How to run and test

```
npm install
npm test              # 13 engine and codegen tests, no browser
npm run test:lean     # generates the theorems and runs the real lean binary
npm run dev           # local canvas with the headers the kernel needs
npm run deploy        # build plus wrangler deploy
```

`scripts/engine-smoke.mjs` prints one line per step for the four built-in exercises and four wrong steps. The manual checklist and the deploy notes are in `docs/ARCHITECTURE.md`, sections "How to run and test" and "Security and privacy".

## What the walkthrough video shows

A real run: a general chatbot confidently returning a wrong derivative, the same step rejected on Pizarra with the reason, the canvas built step by step, the trace panel showing formalize, engine, kernel and verdict, the theorem expanded to show the kernel deciding, an analysis step marked as outside Lean's reach, a step added by Spanish dictation, and the fallback with the model call broken.
