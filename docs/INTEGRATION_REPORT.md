# Integration report

The lesson and the building game, merged into one journey on one site.

| Source | Repository | Commit used |
|---|---|---|
| Lesson | `tarun-figmaboy-838/learning-triangle` | `4e1d7b49ee89c65eb9b1925e4647c76782999529` |
| Game | `tarun-figmaboy-838/BEAVAR-BUILDER` | `0637c59d132fec10605d2e2f2dc49851b3e2b289` |

Neither source repository was changed. All work is in this project (`Bridge-Builder`).

## The journey

```
Title (the site before the bridge; where the browser holds sound back, Tap to start first; the sign drops with its sounds; Play)
 └ Play → the opening on the live site, about 25 s at real narration speed (docs/PERFORMANCE_REPORT.md)
     establish: the camera drifts in over the canal; the pontoon surfaces, the frames drop onto it
     I01 "We've got a bridge to build!"          the missing sections of the bridge glow on the deck
     I02 "We'll use these triangular frames…"     the camera leans to the yard, the operator points, the frames lift and settle
   → the crew's huddle at the plan table (4 lines; "Are all the triangles the same?" sets up the lesson)
   → the camera pushes in on the plan; the blueprint unrolls on the worktable
 └ the lesson: L01–L10, R01, CFU01, CFU02, T01, L11–L18, R02, CFU03, CFU04, L19–L22, CFU05, CFU06, RECAP, SUMMARY
 └ SUMMARY "Build the bridge" → the blueprint rolls back up, the table slides up off the screen with it, the camera pulls back over the site, the crane drops back in and the yard returns
 └ the crane demo, once → task 1 … task 6 (isosceles, equilateral, scalene, acute, right, obtuse)
 └ the bridge completes; the BRIDGE BUILT! sign; a car crosses; Build it again | Start over
```

**Skip intro.** One key on the HUD covers the opening and the huddle. Pressed at any point there, it cancels what is playing and lands on L01 with the worktable ready. It never grants anything and never opens the building tasks. A double press skips once.

**After Build the bridge** the game goes straight to the crane demo. There is no second title, practice round, Play gate, redirect or iframe.

**Music** plays one score throughout, with a soft dip when its mode changes: site, workshop, building. Mute holds across the whole journey.

## Architecture

The game is the shell. It owns the one page, the boot, the screen manager, the state, the camera, the input, the audio and the narration. The lesson comes in as a screen.

| Part | Where | Notes |
|---|---|---|
| Page and boot | `index.html`, `js/boot.js`, `js/app.js` | `boot.js` loads the text, then the bundle. `app.js` wires everything and registers the screens: `title`, `intro`, `learning`, `how-to-play`, `gameplay`, `complete`. |
| Lesson screen | `js/screens/learning-screen.js` | `createLearningScreen({ …, learningNext: 'how-to-play' })`. The lesson's `main.js` is not used. It adds the `#workshop` layer (in `index.html`) and `css/learning.css`. |
| Lesson engine | `js/learning/*` | From the lesson: `learning-flow.js`, `learning-content.js`, `workshop-widgets.js`, `crew-huddle.js`, `triangle-model.js`, `triangle-canvas.js`, `triangle-figure.js`, `debug-panel.js`. The game's richer modules (crane, triangles, bridge, feedback, camera, audio) serve every lesson API they call. |
| Progress | `js/core/session-progress.js` (new) | Which screens were played to their end, `lessonCompleted`, `gameCompleted`, `reviewMode`. See *Completion* below. |
| State | `js/core/game-state.js` | New fields: `learningScreen`, `learningState`, `learningResults`, `learningError`, `lessonDone`, `lessonCompleted`, `gameCompleted`, `reviewMode`. |
| Screen manager | `js/core/screen-manager.js` | A visit counter. `goWhenReady(name, payload, { fromScreen, fromVisit, signal })` waits for a running transition, then drops a stale request: the visit it came from has ended, or its signal aborted. `onError` reports a failed enter. |
| Address options | `js/core/url-options.js` (new) | A pure parser, unit-tested. Jumps are honoured only in a review visit (`?debug=1`, `?dev=1`). `?fail=` only with `?qa=1`. Everything else is ignored and reported. |
| Scene activity | `js/core/scene-activity.js` (new) | The water, wildlife and crane loops run only while the site is visible (not under the worktable) and the page is visible. |
| Motion | `js/core/gsap-bridge.js` (new), `js/libs/gsap.min.js` | GSAP 3.15.1, vendored. Reduced motion plays timelines at once. New motion (Skip intro, the handoff fade) uses GSAP with transform and opacity only. |
| Narration | `js/core/voice-manager.js` (rewritten) | One owner. Clips by text key, with a bounded, deduplicated prefetch queue. See `docs/VOICEOVER.md`. |
| Sound and music | `js/core/audio-manager.js` (merged) | One owner. The game's effects plus the lesson's 15 effects (chime, fanfare, measure, paperUnfold, pencil, protractorSlide, protractorSweep, snapEqual, snapRight, softNo, stamp, tapeIn, tapeLock, tapeOut, vertexPick), and the lesson's music with modes and ambience. Muted means nothing is scheduled or played. |
| Text | `locales/locales.json`, `js/i18n.js`, `js/core/i18n-bridge.js` | Every visible and spoken line by key: 282 keys, English. `locales/locales.js` is the same text for pages opened from disk. |
| Pictures by phase | `js/data/asset-phases.js` (new) | Loaded in order: title, site, crew, workshop, ending. Each screen waits only for its own phase. |
| Build | `tools/build.py`, `tools/optimize_image.py` | One reproducible build, written into the project folder, which is what Vercel serves (`vercel.json`, no build on deploy). New art goes through `optimize_image.py`. |

## Completion: what grants what

- **The lesson.** `lessonCompleted` turns true only in `progress.completeLesson({ via: 'summary-cta' })`, called when SUMMARY's *Build the bridge* is pressed. Every one of the 33 screens must have been played to its end (`onScreenDone`), and the visit must not be a review visit. None of the following grants it:
  - a truthy `run()`;
  - a review or debug jump;
  - a timeout or a missing picture;
  - an exception (the screen shows Retry instead);
  - Skip intro.

  Covered by `tests/journey.test.js` and the browser journey.
- **Opening the tasks.** `how-to-play` and `gameplay` open only if `progress.mayBuild` (the lesson is complete, or it is a review visit). Otherwise they send the visit back to the lesson.
- **A task.** A correct placement advances exactly once (the game's level engine). `gameCompleted` turns true only after task 6.
- **Fresh on reload.** Nothing is saved on the device.
- **Build it again** resets the game only: the tasks start from task 1 and the lesson stays learned.
- **Start over** resets everything: the screens done, the lesson, the game, the lesson's results, and the title.

## Lesson fixes

- **Retry instead of skip.** A screen that throws no longer logs the error and moves on. It stops on a Retry panel (`.ws-retry`) and records `learningError`. *Try again* plays that screen again from its start, keeping the learner's earlier answers. Test it with `?qa=1&debug=1&lesson=L05&fail=L05`.
- **Help after 3 attempts.** Help comes after 3 genuine wrong attempts, drags included. A gesture the device cancels is not an attempt, and a tap without a move is not an attempt.
- **Isosceles.** Isosceles means exactly two equal sides; the side and angle classes are independent (`triangle-model.js`, `tests/learning-model.test.js`). The lengths shown (`formatCmValue`) are the same numbers the checks use, so a check never disagrees with the evidence on screen.
- **Narration failure.** If narration fails, the captions carry the line on their own timing.
- **Review mode.** `?debug=1` is the manual review mode, with the panel (list, Back, Next), tagged REVIEW. Review jumps are kept apart from progress.

## Lifecycle

- **Per-visit scope.** Every screen captures its visit's signal before its first await. Timers, animation frames, pointer captures, listeners, narration and transitions belong to that visit, and leaving cancels them all.
- **Tutorial fix.** The tutorial (`how-to-play`) now cancels on exit. Its demo is not awaited in `enter`, and its move to task 1 goes through `goWhenReady` from its own visit, so a late advance after leaving cannot fire. The demo's frame is discarded on exit.
- **Handoff races.** `tests/journey.test.js` covers transition rejection and stale requests: a request waits instead of being dropped; stale `fromScreen`, `fromVisit` and signal requests are ignored; a rejected enter; two waiters.
- **Hide and resume.** A hidden page or the turn-the-device card holds the journey: music and narration pause, the loops stop and the held keys let go. On return everything resumes and the captions stay in step.
- **Input release.** Window blur and `pointercancel` release the crane keys.

## Presentation

- **Stage.** A 1920 × 1080 stage, letterboxed 16:9 in any window, with safe areas respected.
- **Touch targets.** At small sizes the keys grow (`--control-boost`, `--ui-boost`) so that every touch target is at least 44 CSS px.
- **Portrait.** A phone held upright (stage scale below 0.3) gets a turn-the-device card.
- **Input.** Mouse, touch and keyboard all work.
- **Reduced motion.** Honoured throughout: no idle sway, timelines finish at once, the hook still plays its lines.

## Performance work

- **Phased loading.** The title phase loads first; later phases load in the background. The title's pictures start downloading with the scripts (`js/boot.js`), and the canal backdrop, covered by the title, loads after it.
- **Narration queue.** Bounded (3 ahead, 10 cached, one download at a time), deduplicated, cancelled on mute or skip; evicted clips have their blob URLs revoked.
- **One codec per resource.** Ogg Opus where it plays, else AAC. Byte-identical clips were merged.
- **Pictures.** Every picture is stored at the lowest quality that still measures visually identical to its original (luma PSNR ≥ 42 dB, SSIM ≥ 0.965); oversized art was resized to twice its drawn size (`docs/ASSET_MAP.md`). The water texture loads as a plain picture over http.
- **One copy of everything.** The project folder is the game: no second build copy, the voice stored once, and the full-quality art masters left in the source repositories. The repository download fell from 43.8 MB to about 12 MB.
- **Scene-aware loops.** Each loop owns and cancels its animation frame.
- **Constrained devices.** Water is drawn at 30 fps and at most 0.75 resolution on constrained devices.
- **Bounded particles.**
- **Muted.** No music is scheduled while muted.

Measurements are in `docs/PERFORMANCE_REPORT.md`.

## Deviations from the workspace rules, and why

- **Narration format.** `.ogg` and `.m4a` instead of the localisation skill's `.webm`: the recorded clips were kept as verified (see `docs/VOICEOVER.md`).
- **Existing animations kept.** The game's and the lesson's existing WAAPI and CSS animations were kept as they were tuned and QA'd. GSAP is used for the new motion.
- **Music timer.** The music scheduler keeps a `setInterval`. It schedules audio, not motion.
- **No-script message.** The `<noscript>` message is plain English in `index.html`: without JavaScript there is no text loader.
- **Inline styles.** Some positions are set as inline `style` by script (crew placement on the title, inherited from the game). That is runtime geometry, not authored CSS.

## Not done or not verified here

See `docs/QA_REPORT.md` → *Limits*: real devices, real Safari, GPU frame rates, screen readers.
