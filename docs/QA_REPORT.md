# QA report

What was checked, how, and the result. Every row comes from a script in this repository, and the runs are reproducible.

## Automated checks

### Unit tests

Each suite ran under Node 24 and under JavaScriptCore (`jsc`, Safari's engine), except the offline audit, which is Node only.

| Suite | Covers | Node | JavaScriptCore |
|---|---|---|---|
| `tests/journey.test.js` | the 33 screens in order, the six tasks in order, the isosceles rule, clip coverage, cue words, the completion guard, review never grants, resets, the query audit, `?fail`, and screen-manager races (wait instead of drop; stale `fromScreen` / `fromVisit` / signal; enter rejection; two waiters) | 17 / 17 | 17 / 17 |
| `tests/learning-model.test.js` | classification (isosceles = exactly two equal sides; side and angle classes independent), geometry agrees with the evidence shown | 27 / 27 | 27 / 27 |
| `tests/level-data.test.js` | the six tasks, their frames and answers | 39 / 39 | 39 / 39 |
| `tests/voice-queue.test.js` | the narration queue: bound, dedupe, one fetch at a time, cancel, LRU eviction, blob URL revoke, never the playing or pinned clip | 8 / 8 | 8 / 8 |
| `tests/offline.test.js` (the game folder) | no outside URL in any runtime file; every text key exists; every referenced file exists; English only; every clip in both formats | 5 / 5, 5 / 5 | – |

### The whole journey with real input (`tools/qa/journey.py`)

One visit, played the way a learner plays it: mouse presses, drags and key holds through DevTools or Playwright input, nothing triggered from script. Every screenshot also runs the lesson's layout checks: no overlapping UI, the shape centred and large, text size and contrast, keys at the card's foot.

| Run | Engine | Build | Window | Result |
|---|---|---|---|---|
| A | Chromium (DevTools input) | source | 1366×768, plus resizes | title, the hook, all 33 screens and the handoff passed (395 checks). The run then stopped on a bug in the test script, since fixed; the game part was covered by B. |
| B | Chromium (DevTools input) | `dist` | 1366×768, plus resizes | **every journey step passed** (486 checks): the hook, all 33 screens, the handoff, the crane demo, the six tasks, the ending, Build it again, six more tasks, Start over, Skip intro, mute, the jump links, reload. Failed at the last step: *Try again* did not respond to the mouse (**bug found and fixed**, see below). |
| C | WebKit (Playwright input) | `dist` | 1366×768, plus resizes | every journey step passed (505 checks) except the Retry step, the same bug as B. Console clean. |
| D | Chromium (DevTools input) | `dist` with the Retry fix | 1366×768, plus resizes | **0 failures, 515 checks**, console clean: every step above plus the Retry step (*Try again* replays L05 and it is answered) |
| E | WebKit (Playwright input) | `dist` with the Retry fix | 1366×768, plus resizes | **0 failures, 515 checks**, console clean |
| F | Chromium (DevTools input) | the final single game folder | 1366×768, plus resizes | **0 failures, 515 checks**, console clean |
| G | WebKit (Playwright input) | the final single game folder | 1366×768, plus resizes | **0 failures, 515 checks**, console clean |

**After the last loading changes** (the title pictures fetched early, the backdrop after the title), a quick check in Chromium and WebKit passed (title, Play, the opening, the backdrop in place, each picture downloaded once, no errors or warnings). The full regression was started and stopped at the owner's request with 0 failures so far: journeys 217 (Chromium) and 219 (WebKit) of 515 checks, through the hook and into the lesson; scenarios 45 (Chromium) and 39 (WebKit) checks.

Runs B to E were made while the production build lived in `dist/`. The project folder is now that build (the same optimized files, one copy), and runs F and G repeat the whole journey on it.

The journey runs at four times reading speed with the voice files off (`?vo=0&vorate=4`), so caption timing is what moves the screens. Measured in runs D and E: Play to the blueprint 24.3 s (Chromium) and 24.1 s (WebKit); the crane demo to task 1 17.6 s and 17.5 s. Runs D and E took about 15 minutes each. Real narration speed is measured in [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md).

What one journey run asserts, in order:

- **Title:** the crew, Play, the sound key above every overlay.
- **Hook:** the six lines play in order; Skip intro is offered on the opening and gone after the huddle; Play pressed four times starts one visit.
- **Lesson:** L01 to SUMMARY in the required order (33 screens); every answer screen gets wrong answers first, and the assist appears after the third genuine miss only; *isosceles* accepts exactly two equal sides; `lessonCompleted` is still false on SUMMARY before the key.
- **Handoff:** "Build the bridge" pressed twice gives one handoff; `lessonCompleted` turns true with 33 screens done, not as a review; the screen is How to play.
- **Gameplay:** the crane demo runs once and hands to task 1; the six tasks come in order (isosceles, equilateral, scalene, acute, right, obtuse); a wrong piece and an off-target drop do not advance; a correct placement advances exactly once.
- **Ending:** the finished bridge, the vehicle crossing, the two keys (*Build it again*, *Start over*) named and at least 44 CSS px.
- **Build it again:** the six tasks again, `lessonCompleted` kept, no lesson shown.
- **Start over** (pressed twice): back on the title with everything reset.
- **Skip intro** from the huddle and from the opening: lands on L01 and grants nothing.
- **Sound key:** muted narration falls back to captions.
- **Jump links:** `?start` / `?lesson` without `debug=1` are ignored; with `debug=1` the review panel and REVIEW tag show, `reviewMode` is true and `lessonCompleted` stays false; the D key opens nothing on a learner visit.
- **Retry:** a fault injected on L05 (`?qa=1&fail=L05`) shows the Retry panel instead of moving on; *Try again* replays L05 and the answer is accepted.
- **Reload:** goes to the opening, fresh.

### Scenarios (`tools/qa/scenarios.py`, Playwright)

| Scenario | What it checks | Chromium, `dist` | WebKit |
|---|---|---|---|
| viewports | 1366×768, 1024×768, 852×393, portrait 393×852: the 16:9 stage fits with no scrollbars; every visible key at least 44 CSS px on the title, at the crane and on L05; portrait shows the turn-the-device card, holds the journey and resumes on landscape | pass | pass on `dist` (24 checks, 0 failures); the earlier source run failed only on key sizes, since fixed |
| query | jump links ignored without `dev`/`debug`; unknown values ignored; a review jump is a review visit; unknown parameters ignored; `?fail` ignored without `?qa` | pass | pass (source) |
| doubles | Play ×4 = one visit; the demo's Skip ×2 = one task 1 | pass | pass (source) |
| mute | muted on the title stays muted through the opening; no music; no narration fetched (cache 0, in flight 0); unmute brings the music back | pass | pass (source) |
| autoplay | nothing plays before a tap; Play unlocks sound; no errors while blocked | pass | not available: Playwright's WebKit has no autoplay-policy switch |
| voicefail | every narration request refused: captions carry the opening and the huddle to L01 (19.7 s in Chromium, 19.4 s in WebKit) | pass | pass (source) |
| hide | hidden: the scene's loops stop; the lesson holds for 6 s; shown again, it goes on | pass (emulated) | pass (source, emulated) |
| input | pointercancel, window blur, a held arrow key with blur, and the rotate card mid-hold all let go of the crane | pass | pass (source) |
| motion | reduced motion: the title crew stand still; the opening reaches L01 in about 10 s; the demo hands over | pass | pass (source) |
| nowebgl | no WebGL: the page loads, the hook and L01 run on the still canal, no water loop | pass | pass (source) |
| offline | every request stays on the page's own origin; from disk (`file://`) with the network off, the title, the hook and L01 run with no errors | pass | same-origin check passed (source); `file://` is checked on `dist` in Chromium only |

No console errors in any Chromium `dist` scenario. The Chromium `dist` suite ran in 392 s with 0 failures. Repeated on the final single game folder: **67 checks, 0 failures** in 390 s, the `file://` offline check included.

## Bugs found by these checks, and fixed

| Bug | Found by | Fix |
|---|---|---|
| The sound key sat under the title overlay and could not be pressed on the title | scenarios / mute | the key moved out of the HUD to sit above every overlay (`index.html`, `.mute-button` z-index 35) |
| Keys under 44 CSS px on small windows: How to play's Skip (40 px at 1366, 30 px at 1024), the sound key (32 px at 852×393), the lesson's answer rows (32 px at 852×393) | scenarios / viewports | a `--ui-boost` scale set from the stage scale (`js/app.js`), applied to these keys; answer rows get an invisible 84-unit touch area (`css/learning.css`) |
| *Try again* on the Retry panel did not respond to the mouse or touch: the lesson's input lock covered it in the ERROR state | journey, Retry step (runs B and C) | an ERROR-state exception for the Retry key (`css/learning.css`); checked on source and `dist` in both engines: the key is hit-testable and L05 replays |
| The Retry panel was blue on blue (low contrast) | journey, layout checks | the panel moved to the tracing-paper style with dark-blue text |

Earlier fixes from the integration (lesson order, the isosceles rule, the assist after three misses, the completion grant, review mode, the query audit, cancellation and audio ownership) are listed in [INTEGRATION_REPORT.md](INTEGRATION_REPORT.md) and covered by the unit tests above.

## Known limits

- **Stacked answer columns on small phones.** L19, L20 and CFU05 stack their answers in a column. At 852×393 and in portrait each row measures about 170×32 CSS px. A larger touch area would overlap its neighbour, so these stay below 44 px on small phones. Every other key passes.
- **Visibility is emulated.** `document.hidden` is overridden and `visibilitychange` is dispatched. A real tab switch or a locked phone was not tested.
- **WebKit is Playwright's WebKit build.** It is not Safari on macOS or iOS. No real iPhone, iPad, Android phone or Chromebook was used.
- **Headless rendering.** Runs use software rendering, so frame times here say nothing about a real GPU.
- **Not tested:** screen readers, and a keyboard-only pass of the whole lesson. Keyboard input was covered for the crane and the keys pressed in the journey.
- **The autoplay policy** was tested in Chromium only.
- **Journey speed.** The journey runs at four times reading speed with the voice files off. Narration playback itself was covered by the mute and voicefail scenarios, the voice-queue tests and the performance hook runs.
- **No listening pass.** The real voice-over was not listened through end to end.

## Screenshots

Every run saves a still at each checked step, with its layout checks, in `test-results/` (not committed: run the checks below to make them).

## Running the checks

```sh
node tests/journey.test.js            # and the other tests/*.test.js
node tests/offline.test.js
BROWSER=cdp python3 tools/qa/journey.py        # or BROWSER=chromium / webkit
python3 tools/qa/scenarios.py --browser webkit   # or name scenarios
```

Results go to `test-results/` (not committed).
