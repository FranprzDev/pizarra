# Devpost submission, ForgeHacks December 2026

Track: **AI + Education**
Deadline: December 27, 2026, 12:00 PM ET

## Title and short description

**Pizarra: every step, checked**

A calculus canvas where a student writes a solution one step at a time and every step is checked as it is written, by an exact-arithmetic engine and by the real Lean 4 kernel. A language model reads the messy input and explains the result, but it is never allowed to say that a step is correct.

Live demo: https://pizarra.franutn23.workers.dev
Repository: https://github.com/FranprzDev/pizarra
Video: (link)

## Problem statement and target users

The user is a first-year engineering student in Análisis Matemático I, the course where limits, derivatives and algebraic manipulation stop being exercises and start being a filter. In a normal week the student solves twenty exercises alone and finds out which steps were wrong days later, in class or in the exam. By then the wrong step sits under four correct ones, and the student has practiced the error.

AI tutors answer instantly and introduce a worse failure. In calculus a wrong answer is quiet: a derivative with one term off reads exactly like a correct one, and a beginner cannot tell a correct explanation from a fluent one. The wait was the old problem. Unearned confidence is the new one.

Pizarra is built for that student, on a laptop or a phone, with no account and nothing to install.

## Technical approach and how we used AI

Pizarra separates three jobs that AI tutors usually collapse into one.

**The reading.** The student writes with the pen, the way the exercise is done on paper. The strokes of one line are rasterised and sent to a vision model that only transcribes: it is told not to solve, not to simplify and not to add steps, and unreadable parts come back as `?` with low confidence. The student accepts or fixes the transcription, and the ink is replaced by the typeset card in the same place. Typing stays as the accessible fallback.

**The decision.** Two independent checkers, neither of them a model. First, an exact-arithmetic engine in the browser: rational numbers with BigInt, symbolic derivatives, primitives verified by differentiating the answer, limits of rational functions by cancelling the singular factor, and linear equation steps checked for an unchanged solution. It answers in about a millisecond, with no network. Second, the real Lean 4 kernel, a wasm32 build without Mathlib, running in a Web Worker: it boots once, loads a baked Init snapshot so the slow import disappears, and answers checks through the compiler entry point. Since Lean core knows nothing about calculus, the generated file starts with a small prelude of integer-polynomial functions (`padd`, `pmul`, `ppow`, `pderiv`, `peval`), and each step becomes a theorem the kernel has to prove by evaluating that arithmetic itself: `decide` for identities, derivatives, primitives and limits, `omega` for equation steps with the previous equation as a hypothesis.

**The translation.** Students write in prose, half notation and typos. A language model, running on Cloudflare Workers AI, reads the step and returns JSON with the canonical form, constrained by a system prompt that forbids changing the numbers or the meaning. The canonical form is shown to the student, because the canonical form is what was checked.

**The explanation.** When a step fails, the model reads the checker's own message and turns it into a sentence. It can repair the formalization at most twice, and the panel next to the canvas shows every tool call in order, including which tool the model asked for and what came back.

The rule that holds it together: the model cannot produce a verdict. There are five outcomes, and the interface names the checker behind each one: verified by the kernel, exact by the engine but outside Lean's reach, rejected with the kernel's reason, illegible when what the kernel checked was the model's rewrite of a step the engine could not read, or not verified. Where a checker cannot reach a step, the tool says so instead of filling the gap with a sentence.

Dictation is the fourth piece and it is deliberately not a model. A deterministic grammar in the browser turns Spanish speech ("equis al cuadrado menos cuatro sobre equis menos dos") into the notation the parser understands, so the spoken path cannot invent mathematics either.

## How the solution creates real-world impact

The student gets the correction at the moment of the mistake, which is when it is cheap to fix. The exercise stops being a batch job and becomes practice with a spotter that cannot be talked into agreeing.

For the teacher, the same mechanism produces something a chat window cannot: which step broke, not just that the answer was wrong. "Twelve students lost the same step in the same exercise" is a lesson plan. "The model said it was fine" is not.

The cost matters for reach. Verification at rest is free: static files on a free tier, an engine that runs on a phone, a kernel that downloads once and stays warm, and a model that is only called to read what the student typed. When the model is unavailable, the checks keep running.

## What we built during the hackathon

The project builds on a prototype from December 18, which already had an exact engine, a first Lean layer and Spanish dictation, on a single page with a list of steps. That prototype lives in a separate repository, written before the kickoff, untouched and not part of this entry. Everything in the submitted repository was written inside the window: its history starts on December 21 at 11:17 ART and every commit is public, so the split is verifiable. What was added during the event, and what this entry is:

1. **The canvas.** The step list became a tldraw board with a custom step shape, chained from top to bottom, each step marked on its own and re-checkable when edited, and the board kept across reloads.
2. **The pen.** A handwritten line is rasterised, transcribed by a vision model, shown for the student to accept, and replaced by a typeset card in the same place. This is what makes it usable in the way the course is actually done.
3. **The agent.** A loop in `src/agent/agent.js`: formalize with a free model, check with the exact engine, check with the Lean kernel, repair the formalization at most twice, explain. Every call is emitted to a trace panel, so the loop is visible instead of being a spinner.
4. **The Lean prelude.** The earlier layer only handled linear equations and identities. It now covers derivatives, primitives and limits as well, because the theorems are stated over a small integer-polynomial prelude the kernel evaluates itself.
5. **The Worker.** Static assets, a single `POST /api/agent` route, and Workers AI bound as the credential, so no key exists in the repo or the browser.
6. **The kernel runtime.** The WebAssembly build and its Init snapshot are served from the app's own origin through the Worker, with edge caching, so the page loads them under cross-origin isolation instead of from a public mirror.
7. **Tests and CI.** Thirteen engine and codegen tests, plus a CI job that installs Lean with `elan` and kernel-checks the generated theorems, including a wrong step the kernel must reject.

## What a judge can try

1. Open the limit exercise, write a line with the pen, and watch it become a card that is checked. Press "verificar todo" and all three steps pass, the last one reports the limit is 4, and the panel prints the tool calls.
2. Expand the theorem under a step to see the statement the kernel proved.
3. Change the derivative to `3x^2-6x+3`. The engine names the correct derivative and the kernel refuses the theorem.
4. Change `x = 2` to `x = 3`. The equation check says the solution changed, and `omega` refuses the step.
5. Add a step by dictation. It lands in the composer and is checked like a typed one.
6. Break the model call. The checks keep working and the trace says `sin modelo`.

## What is not there

- The course scope is Análisis Matemático I. Series, multivariable and proofs are out of scope.
- Quotient-rule derivatives, non-linear equation steps and limits at non-integer points are outside one or both checkers, and the interface marks them as such.
- The Lean download is heavy on a cold browser profile, minutes on a normal connection. On a phone the engine is the whole product.
- The interface and the dictation grammar are Spanish only.
- No accounts and no history: a reload starts a new exercise.
