# Devpost fields, ready to paste

Two forms, same project. Everything below is the text for the fields, not a narrative document; the long versions stay in `docs/forgehacks.md` and `docs/zyrelyx.md` if a field needs more room.

Fill `(video)` with the published link, and confirm the repo and demo URLs open with no login before submitting.

---

# ForgeHacks December 2026

## Project name

Pizarra

## Elevator pitch (short description)

A calculus canvas where the student solves by hand and every line of ink is read, typeset and checked, by exact arithmetic and by the Lean 4 kernel. The AI reads and explains. It never decides.

## Track

AI + Education

## Built with

React, tldraw, Lean 4, WebAssembly, Cloudflare Workers, Workers AI, Llama 3.3, Vite, JavaScript, Node.js

## Links

- Demo: https://pizarra.franutn23.workers.dev
- Code: https://github.com/FranprzDev/pizarra
- Video: (video)

## About the project

### Inspiration

Students in Análisis Matemático I check their work against the answer key. That tells them the answer was wrong, not which line broke, so they redo the exercise or ask for help with the wrong question. AI tutors answer instantly and make it worse: in calculus a wrong step is quiet, a derivative with one term off reads exactly like a correct one, and a beginner cannot tell a correct explanation from a fluent one.

### What it does

Pizarra is a canvas where the student solves the exercise by hand. Every line of ink is transcribed, typeset into a card and checked the moment it lands, by two independent checkers: an exact-arithmetic engine in the browser, and the real Lean 4 kernel compiled to WebAssembly. A language model reads what the student typed, formalises it into the notation the checkers accept, and explains the result. It cannot mark a step correct: the verdict comes from the engine or the kernel, and the interface says which one decided. Typing is the accessible fallback, and steps can also be dictated in Spanish.

### How we built it

Three layers. The first is the reading: the strokes of a handwritten line are rasterised and sent to a vision model that only transcribes, with an instruction that forbids solving or simplifying, and the student accepts or fixes what it read before anything is checked. The second is the exact engine, which works with BigInt rationals, never floats: identities are compared as rational functions, derivatives are differentiated symbolically, primitives are checked by differentiating the answer, limits cancel the singular factor, and equation steps must keep the same solution. It answers in about a millisecond and reports the domain, so the app can say "vale para x ≠ 2" instead of pretending an equality is global.

The third is the kernel layer, which compiles every step into a theorem over integer coefficient lists, with a small prelude that gives Lean `padd`, `pmul`, `pderiv` and `peval`. The kernel recomputes the arithmetic itself and closes the goal with `decide`, or with `omega` for linear equation steps, where the previous line becomes the hypothesis. Mathlib is not involved, which is what makes the runtime small enough to run in a browser.

The agent is a bounded loop with a small set of tools the model can ask for: the exact engine, the kernel, and the rule that checks whether a step follows from the previous one. The trace shows which tool it asked for and what came back. It reads the kernel's own error and retries the formalisation at most twice, and it never retries the mathematics. If the exact engine already rejected what the student wrote, a repair may change notation but the verdict stays rejected, so the loop cannot launder a wrong step into a verified one. Every tool call is printed in a panel next to the canvas.

### Challenges we ran into

Getting a proof assistant to answer at typing speed in a browser. The first version downloaded a 330 MB WebAssembly build and could only prove linear steps; the current one boots a smaller runtime, keeps it warm in a worker, and checks derivatives, primitives and limits as well, because the prelude makes the kernel redo the arithmetic instead of trusting the engine.

The other hard part was honesty. It is easy to let a language model smooth over a failure, and that is the one thing this product cannot do. The five verdicts, the two guards and the visible trace all exist for that reason.

### Accomplishments we're proud of

A step that Lean refuses is shown as refused, with the kernel's own message, next to the engine's verdict. The distinction between "the kernel proved it" and "the engine computed it" is on screen for every card. And the checks keep working with the model switched off.

### What we learned

Formal verification and a good product are compatible if you choose the slice carefully. Polynomial and rational arithmetic covers most of a first calculus course, and it fits in a prelude small enough to ship.

### What's next

A teacher view that shows which step broke for a whole class, and coverage for the families the checkers cannot reach yet: quotient-rule derivatives and non-integer limit points.

### Prior work, and what was built during the event

The rules ask that a project built on earlier work say clearly what was added during the event. Both lists below are checkable against the public commit history.

**What existed before the kickoff (19 December 2026, 14:00 ART).** A prototype built on 18 December and deployed at pizarra.franutn23.workers.dev: a single page, not a canvas, with a fixed list of exercises, one textarea per step, and no agent, no handwriting and no persistence. It had four files. An exact engine with rational arithmetic, symbolic derivatives, limits, primitives checked by differentiating the answer, and linear equations. A Lean 4 layer that fetched a public WebAssembly build of about 300 MB from a CDN and could state linear steps with `omega` and polynomial identities with `decide`, skipping limits, derivatives and integrals with an explicit note. A Spanish dictation grammar. And the page that wired them together. That prototype was never developed in this repository and has no commit history here; the deployment is the artefact that survives it.

**What was built inside the window.** The repository was created on 21 December 2026 at 14:15 UTC, its history begins at 14:17 UTC the same day, and every commit in it is dated on or after that moment. None predates the kickoff, and the full list is public at github.com/FranprzDev/pizarra/commits/main. Inside the event we built:

- the tldraw canvas, one card per step, with the verdict and the domain on each card, and the board kept across reloads;
- the pen: a handwritten line is rasterised, transcribed by a vision model that only transcribes, shown for the student to accept, and replaced by typeset maths in the same place;
- the step compiler to Lean theorems with a prelude the kernel evaluates itself, covering derivatives, primitives and limits as well as identities and equations;
- the agent loop, with tool choice, kernel-error repair bounded to two attempts, and two guards: no green card on a repaired step, and no green card on a step the student did not write;
- the kernel runtime, rebuilt to work in a browser and served from our own origin: a wasm32 build without Mathlib with a baked Init snapshot, the threading fix that made it boot, and the measured boot numbers;
- the Worker that serves the app, transcribes handwriting, proxies the model on Workers AI and serves the runtime from the edge;
- thirteen engine and codegen tests plus a CI job that installs Lean and asserts the kernel accepts true steps and rejects a false one;
- the documentation, the architecture write-up, the two recorded cuts and both Devpost drafts.

**What came from the prototype.** The idea, and three algorithms restructured for the new app: the exact engine, the Lean layer and the dictation grammar. The overlap is measurable: comparing non-comment lines of at least 12 characters, each distinct line counted once, 59 of the prototype's 475 engine lines appear verbatim in the current engine, 13 of its 204 Lean-layer lines survive (the `padd`, `pmul` and `ppow` definitions the prelude kept) and 19 of its 143 dictation lines survive (the phrase table). The prototype's page shares one line with the current UI. The canvas, the pen, the agent, the Worker, the runtime hosting, the tests and the CI did not exist before the kickoff.

### Gallery

- `pizarra-cover.png`: title card with the theorem and the verdict vocabulary.
- `pizarra-architecture.png`: the three layers and where each check runs.

---

# Zyrelyx Global AI Hackathon

## Project name

Pizarra

## Elevator pitch (short description)

An agent that reads a handwritten calculus step and verifies it with two independent checkers, an exact engine and the Lean 4 kernel, and is not allowed to produce a verdict itself.

## Category

Autonomous agents / agentic developer tooling

## Built with

React, tldraw, Lean 4, WebAssembly, Cloudflare Workers, Workers AI, Llama 3.3, Vite, JavaScript

## Links

- Live deployment: https://pizarra.franutn23.workers.dev
- Repository: https://github.com/FranprzDev/pizarra
- Technical walkthrough: (video)
- Architecture write-up: `docs/ARCHITECTURE.md` in the repo

## About the project

### What it does

A student solves a calculus exercise by hand on a tldraw canvas. Each line of ink is transcribed, accepted, and turned into a card. For every card the agent formalises the step, calls an exact-arithmetic engine, calls the Lean 4 kernel, reads the diagnostics, repairs the formalisation at most twice, and explains the outcome. The student sees a verdict per card and the trace of the loop behind it.

### Why it is an agent and not a wrapper

The loop has a stop condition that is not the model's confidence: the kernel accepted, the kernel rejected, or two repairs are spent. Its tools return reasons, not booleans, and the loop consumes them. The model cannot produce a verdict: the verdict is computed from the kernel's diagnostics and the engine's result, and the interface names which checker decided. With the model unavailable the loop degrades to the deterministic path and keeps checking.

### How we built it

The exact engine works with BigInt rationals: identities as rational functions, symbolic derivatives, primitives verified by differentiating the answer, limits by cancelling the singular factor, equation steps by an unchanged solution. The kernel layer compiles each step into a theorem over integer coefficient lists with a small prelude, closed by `decide` or `omega`. The loop runs in the page, next to the engine and the kernel, so a keystroke never becomes a server round trip; the Worker only serves the bundle, forwards one model call to Workers AI through a binding, and serves the Lean runtime from its own origin with edge caching.

### Error and edge-case handling

Model down, quota spent, or a non-JSON answer: the loop records it and checks the raw step. Formalisation unsupported: the engine retries with the student's own text. Repair that would change the meaning: the guard keeps the rejection. Kernel not ready or failing: the header says so and the engine verdicts stay. Step outside the kernel's reach: marked as such, never guessed at. A check that exceeds three minutes is abandoned with the engine verdict preserved.

### What is novel

The authority is inverted. The model is a translator between a student's handwriting and two formal checkers, and the interface draws the boundary between "the Lean kernel proved this", "the exact engine computed this" and "nothing can decide this step yet". The agent's job is to move steps across that boundary, not to talk over it.

### What's next

A teacher-facing view of which step broke across a class, and a storage layer. Both are additive and neither touches the verification path.

### Gallery

Same two images as above.
