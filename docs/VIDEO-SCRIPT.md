# Video script

One cut, 2:55 of material for a 3:00 limit, English voiceover, Spanish interface on screen. The dictation beat is out of the cut: it needs a microphone, and it is not filmed anywhere it has not been tested. It serves both entries: ForgeHacks allows up to three minutes and Zyrelyx asks for a technical walkthrough, and this covers the architecture in the trace and theorem beats.

Record it after the kernel boots in the browser you will record on. Pre-warm it before the first take: open the page, wait for `kernel listo`, then start recording, so no shot includes a download. If the first load is part of the story, say the number instead of showing the wait.

Rules for the take: every shot is a real run, no mockups, no cuts that hide a failure, and the honest edge stays in.

---

## 0:00 – 0:15 The problem

**On screen.** A general chatbot answering "what is the derivative of x³ − 3x² + 2x?" with `3x² − 6x + 3`. Cursor highlights the wrong constant. Cut to Pizarra: the same step typed, marked red, message `la derivada da 3*x^2-6*x+2, no 3*x^2-6*x+3`.

**Voice.** "Ask a chatbot for a derivative and it answers in a second. Half the time it is right. In a calculus course, the other half is the problem: it sounds exactly the same. This is Pizarra. You write the step, and the step is checked."

## 0:15 – 0:35 What it is

**On screen.** The canvas, empty exercise. Type step one of the limit: `(x^2-4)/(x-2) = (x-2)(x+2)/(x-2)`. It lands as a card labelled `IDENTITY` and turns green with `verificado por Lean`. Type the second, green. Type the third with a wrong value, red, with the reason.

**Voice.** "A canvas for Análisis Matemático I. Every step is a card, and every card is decided the moment you write it. Two things decide: an exact engine that runs in the browser, and the Lean 4 kernel. A language model reads what you typed and formalises it. It never decides whether you are right."

## 0:35 – 1:05 The engine

**On screen.** Click the wrong card: its step loads into the composer at the bottom and the button reads `actualizar paso`. Fix the value there, press it, and the same card turns green. Open the side panel and point at the trace: `formalizar`, `motor exacto`, `kernel de Lean`, verdict. Then select the middle card, break it on purpose, press `actualizar paso`, and show it turn red while the rest of the canvas stays put.

**Voice.** "The first checker is exact arithmetic: rational numbers, no floating point, no sampling. Identities, derivatives, primitives, limits, linear equations. It answers in about a millisecond, with no network, and it also tells you where the equality holds: this one is valid for x different from 2."

## 1:05 – 1:45 The kernel

**On screen.** Switch to the linear equation exercise. Press "verificar todo". Cards turn green one by one, each showing `✓` from the kernel. Expand the theorem under the last card: `theorem paso_3 (x : Int) (h : 2 * x + (-4) = 0) : 1 * x + (-2) = 0 := by omega`. Hold on the theorem for three seconds.

**Voice.** "The second checker is the real Lean 4 kernel, compiled to WebAssembly and running in a worker in the page. Every step becomes a theorem. For equations, Lean proves that the previous line implies this one, with omega. For identities, derivatives and primitives, the kernel recomputes the arithmetic itself and compares. This is the theorem it proved for the last step. The model did not write it and could not have faked it."

## 1:45 – 2:10 The honest edge

**On screen.** Go back to the canvas. Add the step `d/dx (sin(x)) = cos(x)`. The card comes back labelled `DERIVATIVE` and `fuera del alcance`, and the panel shows why: `motor exacto ✗ no puedo comparar esta expresión de forma exacta` and `kernel de Lean · la capa Lean no cubre esta derivada`. Hold on the two lines long enough to read them.

**Voice.** "Here is what happens when Pizarra does not know. A derivative of a sine, and neither checker can decide it: the exact engine has no symbolic sine to compare, and Lean core does not know analysis. So the card says so. No verdict, no green, no invented answer. The line between what it can prove and what it cannot is drawn on screen, not hidden behind a confident sentence."

## 2:10 – 2:40 The fallback

**On screen.** Block the model call in the browser (DevTools, offline for `/api/agent`), then verify a step. The trace shows `sin modelo`, and the card still gets its verdict from the engine and the kernel.

**Voice.** "And when the model is unavailable, nothing about the verdict changes. The checks keep running, the explanations stop, and the trace says why. Verification does not depend on the model being alive."

## 2:40 – 2:55 Close

**On screen.** Full canvas with the exercise complete. Cut to a title card: `Pizarra`, the live URL, the repo URL.

**Voice.** "Pizarra: two independent checkers, one language model, and a rule that holds the whole thing together. The model can explain a step. It cannot tell you it is correct. Live at pizarra.franutn23.workers.dev."

---

## Recording notes

- Record at 1080p, 30 or 60 fps, browser window without bookmarks bar, zoom at 100 percent so the code and the messages are legible.
- Do the two "wrong" edits on purpose and keep the reaction time short; dead air reads as doubt.
- Subtitles in English, generated then corrected by hand. The interface strings stay in Spanish, so the subtitles carry the meaning for a judge who does not read it.
- Music: none, or something at minus 25 dB. The clicks are part of the proof.
- If the kernel takes more than a few seconds to answer on camera, cut the wait and put the measured number on screen instead. Never show a sped-up clip without labelling it.
- Keep the raw file. If a judge asks for an unedited run, the recording of the full session is the answer.

---

## Cut as recorded

The take is shorter than the beats above: the app answers in a second, so the recording is 62 s of real run and the narration is written to that length. Same order, same rules.

Recorded cut: 61.4 s in total, end card included. Final file: `media/pizarra-demo.mp4`.

| clip | on screen | seconds | narration |
| --- | --- | --- | --- |
| A | 0:00–0:23.8 · the limit exercise, three steps, the last one wrong, then the wrong card rewritten and the middle one broken on purpose | 23.8 | "Ask a chatbot for a derivative and it answers in a second. Half the time it is right. In a calculus course, the other half is the problem. This is Pizarra: you write the step, and the step is checked. Two checkers decide. An exact engine, and the real Lean 4 kernel." |
| B | 0:23.8–0:48.6 · the linear exercise checked by the kernel with the theorem open, then the sine step that neither checker can decide | 28.6 | "Every step becomes a Lean theorem. For equations, Lean proves that the previous line implies this one, with omega. For identities, the kernel recomputes the arithmetic itself. This is the theorem it proved. The model did not write it, and could not have faked it. And when neither checker can decide a step, the card says so: no verdict, no green, no invented answer." |
| C | 0:48.6–0:57.9 · the model call blocked, a step still checked, then the board | 9.7 | "Pizarra. Two independent checkers. The model can explain a step; it cannot tell you it is correct." |

The takes were made with Playwright against the deployed app (`rec/a.mjs`, `rec/b.mjs`, `rec/c.mjs` in the repo): a real browser, the real cursor, no mockups. The camera is pinned during a take, because tldraw moves it on its own and a shot at 33 percent is unreadable.

---

## Cut as recorded, long cut (2:22)

The long cut is the entry's main video: `media/pizarra-demo-2min.mp4`, 2:22, 1600x900, English narration, Spanish interface. The 61 s cut above stays as the short backup. Same rules as the take: real run of the deployed app, no mockups, the honest edge kept in.

Footage was recorded with Playwright against `https://pizarra.franutn23.workers.dev` (scripts in `tools/rec2/`), slowed to 0.85x so the interface can be read, and cut with ffmpeg. Narration is six plus one clips, one per beat.

| time | on screen | narration |
| --- | --- | --- |
| 0:00–0:05 | title card: Pizarra, every step checked, the deployed URL | none |
| 0:05–0:17 | the limit exercise: `verificar todo`, the three steps turning green, the trace filling with `eligió check_exact` and `kernel de Lean` | hook |
| 0:17–0:35 | the closing step selected: the trace names the tool the model asked for, then the kernel, then `lo pide la regla del producto: el verde lo da el kernel` | tools |
| 0:35–1:02 | the despeje exercise: the answer `2 = x` drawn with the pen, the reading bar showing what it recognised, the card typeset in the place of the strokes, verified green | pen |
| 1:02–1:19 | a typed line `(x-1)/(x-1) = 1`: true, and it does not follow. Amber card `no se sigue del paso anterior`, same words in the trace | reject |
| 1:19–1:42 | the closing step verified again and `ver el teorema que verificó el kernel` opened: `theorem paso_2 : Pz.peval [2, 1] 2 * 1 = Pz.peval [1] 2 * 4 := by decide` | edge |
| 1:42–2:04 | the model call blocked for this take (caption on screen says so): `sin modelo`, `el modelo no eligió ninguna herramienta: se verifica igual`, the exact engine and the kernel still decide, all three cards green | nomodel |
| 2:04–2:16 | the board, the amber step still there, the green chain above it | close |
| 2:16–2:22 | end card: repo URL, MIT | none |

What the cut claims, checked against the build it shows:

- The pen beat is the real `/api/recognize` call on a real stroke: the bar says `2 = x` with `alta` before anything is verified. The handwriting in the take is drawn with a mouse, which is harder than a finger; the reading that landed is the one in the cut.
- The edge beat shows the theorem the kernel actually checked: `Pz.peval` and `Pz.pmul` with `decide`, which is the evaluation and the factorisation, not a formal epsilon-delta limit. The limit value itself comes from the exact engine's rule, and the narration says so.
- The fallback beat blocks the model call on purpose so the fallback can be filmed; the caption on screen says exactly that. The code path is the real one: with the model unreachable, the deterministic pipeline answers and the checkers still decide.

- The card label follows the checker that decided. A green card accepted by the kernel reads `verificado por Lean`; when the exact engine confirms a step the kernel cannot decide, the card reads `exacto`, not "verificado". The cut was re-recorded on the build that carries that label and the header line `cada paso, decidido por el kernel de Lean 4 o por el motor exacto`.
