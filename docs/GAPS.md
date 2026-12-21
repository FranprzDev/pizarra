# What is missing before the two submissions are honest and strong

Ordered by impact. Each item says why it matters for the score, not just that it is unfinished.

## 1. The first load is the weakest moment of the product

The kernel works, and the numbers are now measured: 70 MB of WebAssembly in 6 to 11 seconds on a cold browser, and the kernel ready about a second after the assets are cached. After the first load it is not a factor.

The kernel boots and verifies: on a clean load the header goes from `arrancando el kernel…` to `kernel listo`, and the three steps of the first exercise come back `verificado por Lean`. What is left is the weight of that first load, and it is about judges rather than code:

- A judge who opens the demo on a phone, or on a hotel connection, waits for 70 MB plus a 74 MB snapshot before the first kernel verdict. That is a minute or more of a page that looks like it is doing nothing, and it is the moment where a submission gets closed. The header does show the download and the compile as they happen, which helps; a shorter path to the first verdict would help more.
- The boot used to hang in a silent way, and the fix is worth keeping in mind: the runtime is threaded, Emscripten spawns its pthread workers from the script it was loaded from, and inside a blob worker that URL is the blob. They failed to load, the pool never became ready, and `onRuntimeInitialized` never ran. The worker now hands Emscripten a blob URL of `lean.js`, and the pool comes up in about two seconds. If the runtime artifacts ever change, that is the first thing to check.

Nothing to fix in the product for the entries; the video script already pre-warms the kernel before the first take so no shot includes the download.

## 2. No rate limit on `/api/agent`

The route forwards at most eight messages of 4000 characters with `max_tokens: 400`, and any visitor can call it in a loop. Workers AI has a daily free quota shared by every visitor, so one script, or one crawler, takes the model down for everyone until the quota resets. A rate limit per client plus a cache keyed by the step text would close it. The fallback path works without the model, so this is not fatal, but it is the difference between a demo that survives two weeks of judging and one that dies on day one.

## 3. The ForgeHacks rule about existing projects

The rules say: "Projects must be substantially created during the hackathon period. Pre-existing projects are not eligible unless the submission clearly states what was added during the event."

The prototype is from December 18. The submission text handles this in "What was built during the event": it states that the prototype existed, what it did (a list of cards, an exact checker, a Lean button that downloaded 330 MB and proved only linear steps), and what was added inside the window. That is the compliant path and the entry stays eligible.

What would not be compliant: a submission that presents the whole product as built during the event, or a repository history shaped to imply it. A judge who finds the earlier version on the same account after reading that claim is looking at a misrepresentation, and the rules allow disqualification for it. Worth a decision from Fran before the repo history is finalized.

## 4. Two sets of documents in the repo

The repo now has its own `README.md`, `docs/architecture.md`, `docs/submission-forgehacks.md` and `docs/submission-zyrelyx.md`. This folder has fuller versions of the same four plus this gaps list. Both are accurate; they disagree in places (file names, the description of the kernel, the length of the submission texts). A judge who opens both sees two stories.

Pick one set and delete the other. The recommendation is this folder: it keeps the trace, the failure matrix, the per-step limits, the demo shot list and this list, and it is written for the person judging rather than for the person maintaining.

## 5. The video

ForgeHacks requires a public video of three minutes or less showing the problem and how the project works. Zyrelyx requires a technical walkthrough of end-to-end execution and scores it at 15%.

The shot list is at the end of `docs/ARCHITECTURE.md`. Two rules for the recording: every shot is a real run, and the honest edge goes in. The moment where a step is marked as outside Lean's reach, and the product says so instead of guessing, is the most credible thing in the entry. It cannot be shot until item 1 is fixed.

## 6. The interface is in Spanish, the judges are not

Every string, every verdict message and the dictation grammar are Spanish. ForgeHacks is global and Zyrelyx's panel writes in English. A judge who does not read Spanish cannot evaluate the product's clearest surface.

Cheapest fix: an English toggle for the interface and the verdict messages, with the dictation grammar staying Spanish, because that is the point. Second cheapest: English subtitles on the video and a short "what you are seeing" paragraph under the README screenshot.

## 7. No real screenshot of the app

There is a cover card (`assets/pizarra-cover.png`) and an architecture diagram (`assets/pizarra-architecture.png`), both designed, both honest: the cover shows a theorem the kernel really proves, not a mock of the interface.

What is missing is a real screenshot of the canvas with a green card, a red card and the trace panel. It has to be taken once the kernel answers in the browser, because a screenshot of the app with no kernel verdict would show the product with its main claim missing.

## 8. Devpost fields

- A gallery image, roughly 1200x630. Same shot as above.
- "Built with" tags: tldraw, Lean 4, WebAssembly, Cloudflare Workers, Workers AI.
- The demo URL in the README and in both submissions has to be the URL a judge can open with no login. Confirm it after the next deploy.

## 9. Mobile

The kernel is 100 MB of WebAssembly plus a 74 MB snapshot on a cold profile. On a phone the engine is the whole product, and the canvas has to be usable with one thumb. Worth ten minutes of testing on a phone before the video, because a judge will open the link on one.

## 10. Put a measured number on the kernel

The architecture says the kernel reports `elapsed` per check and has a three-minute ceiling. It does not give a number, because the kernel has not completed a check on the deployed build yet. Once item 1 is fixed, measure it and put it in the README and in the video. A judge who sees "0.3 s per step, measured" trusts the rest of the numbers more.
