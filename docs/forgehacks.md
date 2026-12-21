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

## Prior work, and what was built during the event

ForgeHacks requires that the project be substantially created during the hackathon, and that a project built on earlier work state clearly what was added. This is that statement, with the evidence.

### What existed before the kickoff (19 December 2026, 14:00 ART)

A working prototype, built by the team on 18 December and deployed at pizarra.franutn23.workers.dev. It was a single page, not a canvas: a fixed list of exercises, one textarea per step, no agent, no handwriting, no persistence. Four files, captured from that deployment on 21 December before it was replaced:

- `app.js` (11.9 KB): the page, the exercise list, the step cards, the dictation wiring, the Lean button.
- `engine.js` (27.8 KB): exact rational arithmetic with BigInt, symbolic derivatives, limits by substitution and L'Hopital, primitives checked by differentiating the answer, linear equations, and a check that a step starts where the previous one ended.
- `lean.js` (13 KB): generated a Lean 4 file and compiled it with a public WebAssembly build fetched from `lean4-wasm.timqian.com`, about 300 MB on a cold browser with a twenty-minute ceiling. Without Mathlib it could state linear equation steps with `omega` and polynomial identities with `decide`, and it skipped limits, derivatives and integrals with an explicit note.
- `voz.js` (9 KB): a Spanish dictation grammar that mapped speech to the engine's syntax.

The prototype has no commit history in this repository, because it was never developed here. The date of 18 December is the team's record; the deployment above is the artefact that survives it.

### What was built inside the window

This repository was created on 21 December 2026 at 14:15 UTC. Its history begins at 14:17 UTC the same day, and every commit in it is dated on or after that moment: none predates the kickoff, and the full list is public at https://github.com/FranprzDev/pizarra/commits/main.

| Area | What the commits did |
| --- | --- |
| Exact engine | rational and polynomial core, the parser, the step decisions (`369498b`, `52ff2ef`), the continuity rule that makes a true step which does not follow from the previous one say so (`f242c60`, `a3681ab`) |
| Canvas | tldraw board with a step shape, cards chained and re-checkable, the composer, framing, the statement card (`100083c`, `bd27f83`, `72aa5ed`, `02e225d`, `6b555e0`), the board kept across reloads (`f0f73b2`) |
| The pen | handwriting rasterised and transcribed, a line read only once the pen is up, the ink replaced by typeset maths in place (`96faba2`, `2b0fafc`, `7cd1ad5`, `ede89f5`) |
| Agent | formalise, check, repair bounded to two attempts (`def7da4`), the guard that keeps a wrong step rejected (`46988a9`), the guard that refuses a green card on a step the student did not write (`83c6515`), tool choice with the deterministic pipeline as the fallback (`e2a9479`, `7c080e4`, `cb81b06`) |
| Kernel runtime | served from our own origin (`a41af1e`), wasm32 build without Mathlib with a baked Init snapshot (`5c9da7d`), worker and threading fixes (`a89b17e`, `d6eb068`, `84b01c2`, `b673d06`, `761275b`), measured boot numbers (`6f586c5`) |
| Engine verdict before the kernel | the fast verdict painted while the kernel compiles (`dca735a`) |
| Docs, tests, CI, video | README and architecture, the submission drafts, the thirteen tests and the CI job that kernel-checks the generated theorems, the two recorded cuts (`49cab12`, `4aeba4a`, `9c3ec0c`, `5e510fe`, `dc3bccd`, `261ee72`, `d5aa63e`, `64b317f`, `7acba2a`, `4868eaa`) |

### What is shared with the prototype

The idea, and three algorithms that were restructured for the new app: the exact engine (one 27.8 KB module became four modules), the Lean layer (a CDN iframe became a worker with a self-hosted runtime and a prelude the kernel evaluates itself) and the dictation grammar. The overlap is measurable and worth stating plainly: counting non-comment lines of at least 12 characters, compared as trimmed strings and each distinct line once, 59 of the prototype's 475 engine lines appear verbatim in the current engine, 13 of its 204 Lean-layer lines survive in the current Lean layer (the `padd`, `pmul` and `ppow` definitions the prelude kept) and 19 of its 143 dictation lines survive in the grammar (the phrase table). The prototype's page shares one line with the current UI. Everything else, the canvas, the pen, the agent, the Worker, the runtime hosting, the tests and the CI, did not exist before the kickoff.

If a judge wants to check any of this, the commit list is public and every entry above is one link away: https://github.com/FranprzDev/pizarra/commits/main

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
