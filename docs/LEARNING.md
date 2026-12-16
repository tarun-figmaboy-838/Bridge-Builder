# Triangle Workshop (the learning section)

*Integrated into the Bridge Builder journey (see `docs/INTEGRATION_REPORT.md`); this page describes the lesson itself.*

The lesson from `Triangles.pdf` (learning screens and checkpoints), rebuilt inside the Bridge Builder world
and corrected against the screenshot QA sheet (`Beaver_Learning_Bug_Sheet`, rows 01–32; the traceability
table is in `docs/QA-CORRECTIONS.md`). Only the deck's mathematics, order, questions, answers and
measurements are used, with the QA sheet's wording corrections.

## Flow

```
Title (Tap to start where the browser holds sound back, then the sign drops with its sounds) → Play → the opening on the live site (js/screens/intro-screen.js): the camera establishes the site, the
       pontoon surfaces and the frames drop onto it; "We've got a bridge to build!" (the missing sections glow);
       "We'll use these triangular frames to build it." (the camera leans to the yard, the operator points, the
       frames lift and settle).
→ The crew's huddle at the plan table (js/learning/crew-huddle.js): four lines; "Are all the triangles the same?"
       Skip intro (one key for the opening and the huddle) goes straight to L01.
→ The camera pushes in on the plan; the scene settles on the site's worktable and a blueprint unrolls on it.
→ 33 screens (js/learning/learning-content.js). A definition (a kind is named: L06, L08, L10, L14, L16, L18) and
  every check for understanding (CFU01-06) end on a NEXT key at the paper's bottom right: the learner moves on.
  Any other teaching screen moves on by itself after a calm beat (1.3-2.5 s) once its line has been said, an
  interaction moves on at success. The geometry moves on the spoken word (cues in learning-flow.js, timed by the
  narration's word times); the measuring (L04 the tape, L11 the protractor) starts once the line has been said.
  A drag task's 3rd miss shows the answer (the hand moves the corner) and explains it; a gesture the device
  cancels, or a tap without a move, is not a try.
  A screen that fails shows Retry (Try again plays it again); it never moves on by itself.
→ Recap: the game's camelback bridge as a plan at the top of the blueprint, a card per kind across the sheet under
  it. Kind by kind: the card springs in, its plate stamps in on the spoken name while that kind's triangles are
  pencilled onto the plan, and on the rule the card comes forward while the same triangles light in its colour.
→ Handoff: that plan grows to fill the sheet and every kind lights in turn with its plate in the row under it;
  "Build the bridge" grants the lesson (only now, and only if every screen was played to its end), the blueprint
  rolls back up, the table slides up off the screen with it, the camera pulls back over the site, the crane drops
  back in, the yard returns and the crane demo starts
  (js/screens/how-to-play-screen.js), then task 1.
```

Review aid: `?debug=1` (manual review mode; the D key shows / hides the panel) adds a screen list with Back /
Next, tagged REVIEW. A review visit never grants the lesson, and the D key does nothing in a learner's visit. With it on
nothing moves on by itself; Back replays the previous screen from its start (js/learning/debug-panel.js).

| Step | Kind | What happens |
|---|---|---|
| L01 | draw | the triangle is drawn corner → side → corner with the pencil; "This is a triangle." |
| L02 | count | sides counted 1, 2, 3 as "3 straight sides" is said; the closed shape is highlighted |
| L03 | types | three different triangles drawn left to right; on "Let's explore them!" the camera moves into the first |
| L04 | measureSides | a construction tape measure along each side: case, blade with cm marks, lock, reel back; the length pops only once the tape has gone |
| L05 | question | "What do you notice about the sides?" (right / wrong spoken; a wrong option stays out) |
| L06 | discover | three tones; "A triangle with three unequal sides is called a scalene triangle." → Scalene Triangle |
| L07 | drag | "What if two sides of this triangle were equal?" → drag; the equal sides light up; praise |
| L08 | discover | the learner's own triangle: exactly two equal sides → Isosceles Triangle |
| L09 | drag | "What if all three sides…?" "Let's find out." "Drag a vertex to make all three sides equal." |
| L10 | discover | the equal sides highlighted one after another → Equilateral Triangle |
| R01 | recall | scalene, isosceles, equilateral side by side, each named on its word |
| CFU01 | sort | four triangles on the bench (order never over their own tray), three trays; drag or tap-tap |
| CFU02 | drag | "Drag any vertex to make this an isosceles triangle." |
| T01 | bridgeAngles | the three kinds by sides (lengths only); "But what about their angles?"; camera into the first; ? in each corner |
| L11 | measureAngles | "Let's measure them."; a protractor on each corner (centre on the vertex, base on a side), the needle sweeps, it lifts off; the value pops only once it has gone |
| L12 | question | the camera zooms out (the shape does not change); "What do you notice about the angles?" |
| L13 | compare90 | a dashed 90° corner is laid against each angle: all smaller |
| L14 | discover | → Acute-Angled Triangle |
| L15 | drag | make one angle exactly 90° (snaps at 90°; the angles change only under the learner's drag) |
| L16 | discover | the right-angle square (beneath the sides) → Right-Angled Triangle |
| L17 | drag | make an angle obtuse (the same triangle) |
| L18 | discover | only the obtuse angle highlighted → Obtuse-Angled Triangle |
| R02 | recall | acute-angled, right-angled, obtuse-angled side by side |
| CFU03 | multi | which are acute-angled? values inside the corners, thin lines; CHECK; CONTINUE |
| CFU04 | drag | "Drag any vertex to make this a right-angled triangle." |
| L19 | classify | split layout: a fresh triangle big on the left, answers stacked on the right; by its sides; the right answer jumps onto the lane under the triangle as its tag |
| L20 | classify | its angles appear; by its angles; the right answer jumps in beside the first tag, under the triangle |
| L21 | dualTags | the two tags move under the triangle: "both isosceles and right-angled" |
| L22 | dualTags | "classified by both its sides and its angles" |
| CFU05 | classify | split layout; sides, then angles, two tags jump under the triangle |
| CFU06 | label | two triangles, four tags, one by sides and one by angles on each |
| RECAP | recap | the six kinds one by one, each built into the bridge plan above the cards |
| SUMMARY | handoff | the recap's bridge plan grows to full size, every kind lights, then "Build the bridge" |

## Feedback and help

Every interaction has the same feedback states (`data-feedback` on the board; `window.__learning.state().feedback`):
ready → interacting → validating → incorrect → retry … → correct | assisted → transitioning.

- A question: a wrong option turns retry-red, shakes, is struck through and stays out; its line is spoken
  ("Not quite. Look at the three lengths again." / "Not quite. Compare each angle with 90°."), the measurements
  are pointed at again, and the question returns. The right one turns green and its line is spoken.
- A drag: only a completed release that moved the corner and missed the goal counts as a try (a tap does not).
  Tries 1 and 2: "Not quite. Try again." (the way to go is shown again after the second). Try 3: "Let me show
  you.", the ghost hand carries the corner to the goal, and the screen's helped line is spoken. A helped answer
  is never praised and is recorded as helped (`gameState.learningResults[screen] = { attempts, assisted, correct }`).
- The sort, the multi-select and the labelling board count wrong drops / checks the same way; the third wrong
  try on a card (sort) or overall (multi, label) brings the same help.
- While a feedback line is spoken the board is in FEEDBACK, so no tap or drag lands, and no second line can start
  over it.

## Geometry and the camera

`js/learning/triangle-model.js` is the engine: corners in world px, 1 cm = `PX_PER_CM` px. Side lengths,
angles and both classifications are computed from the corners on every frame; nothing is typed in.
Isosceles means exactly two equal sides. A dragged corner is kept usable (`constrainVertex`) and snaps onto an
exact goal position nearby (`snapVertex`): the perpendicular bisector, the circle on the diameter (90°), the
equilateral apex.

One triangle model: the live triangle keeps its corners from screen to screen. Every screen frames it with the
camera (`.ws-camera` in triangle-canvas.js: translate + scale), so zooming in (L03, T01) or out (L12) never
changes a corner, a length or an angle. Pointer input is mapped through the camera, and drag bounds are the
card's view mapped back into the world. The tape and the protractor are drawn in world px, so they read the
true values. `tests/learning-model.test.js` checks every triangle, answer key, row and tag in the content map
under JavaScriptCore; the play-through checks that kept triangles keep their corners.

## Layout: the sheet is filled, the lanes never move

The stage is 1560 × 640; the paper runs to about y 650, and every screen reaches down to about 24 px from its
foot (no empty band under the content). The camera frames the live triangle in a room (`ROOM` in
learning-flow.js) that leaves exactly the lane its screen needs:

- open (draw, count, measure): the whole sheet.
- drag: the sheet down to the foot while the corner is dragged; once solved, the shape eases up (700 ms) into
  `center`, leaving the lane under it for its praise / name (the screen after frames it the same way: no move).
- center / stack: the shape over one lane for its name tag or answers.
- split (L19, L20, CFU05): the shape big on the left, the answers stacked on the right, level with its middle
  (`SPLIT`); the right answer hops in an arc (`jumpFrom` in workshop-widgets.js) onto the lane under the shape,
  squashes as it lands and stamps; a second tag lands beside the first, which makes room, eased.
- rows (L03, R01, R02, T01): three figures at one scale (their lengths compare), every base on one line, as
  big as the sheet's width or height allows (`fitRow` in triangle-figure.js fits what each figure really draws,
  values included); the plates in one line under them.
- boards (sort, multi-select, label, recap): sized to the sheet in workshop-widgets.js. Their picture cards are
  cream drafting cards with a brass rim and dark ink (CSS only), so they stand off the blue sheet.

The camera frames the shape's real ink (`inkBox` in learning-flow.js): its corner dots and its lengths where
they really sit, not a uniform margin, so there is no empty band over a top corner. Left and right stay equal
about the shape's middle (the shape and what is centred under it stay centred); the measuring screens add room
for their tool (the protractor's half-disc, the tape's case).

Angle values keep the same 9 px gap from the arc or square in every corner (`insideLabelPoint`): on the
bisector when the text box fits there, otherwise slid round the arc towards the roomier side of a narrow corner
(never pushed out along the bisector, where it floated). Lengths keep their edge 34 px off the side, so a value
that changes in a drag ("4.9 cm" to "5 cm") only grows or shrinks sideways. A tool and its number are never on
the paper together: the tape reels back and leaves, the protractor lifts off (the corner's "?" fades as it comes),
and only then does the length or the angle pop.

## Modules

```
js/learning/learning-content.js   every screen as data (wording, specs, answers, feedback lines)
js/learning/triangle-model.js     the maths
js/learning/triangle-draw.js      shared SVG geometry (labels, arcs, ticks)
js/learning/triangle-figure.js    static figures (example rows, cards); angle values inside the corners
js/learning/triangle-canvas.js    the live triangle: camera, pencil drawing, tape, protractor, 90° reference,
                                   example rows, dragging, snapping, the help (demonstrate)
js/learning/workshop-board.js     the blueprint: narration strip (whole lines), surface, unroll / roll away
js/learning/workshop-widgets.js   buttons, name tags, praise, options → tags, multi-select, sort board,
                                   label board, the bridge drawing, the ghost hand
js/learning/learning-flow.js      the state machine that runs the screens on one cancellable timeline
js/learning/debug-panel.js        the review aid (?debug=1)
js/screens/title-screen.js        the title (bridge site, architect, sign, Play, push-in)
js/screens/intro-screen.js        the opening, the operator's two lines (I01, I02) on the site
js/learning/crew-huddle.js        the crew's huddle at the plan table: one painted scene, animated (camera turns to
                                   each speaker, the speaker's head nods, push in on the plan), Skip; fresh start only
js/screens/learning-screen.js     huddle / worktable in / lesson / back to the site
css/learning.css                  the blueprint, tools and widgets; css/components.css the title
```

## Assets

| File | Size | How it was made | Used as |
|---|---|---|---|
| `assets/images/background/title-site-v2.webp` (+ `.avif`, lesson) | 1536 × 864, opaque, lossless (AVIF 46 dB) | Figma AI (`generate_image`, cropped from 1536 × 1024) | the title: the city canal before the bridge (three piers and a bare deck, steel stacked on the far quay, a crane at the edge), an open quay terrace on the left for the crew |
| `assets/images/ui/title-logo-v3.webp` | 1479 × 655, transparent, lossless | Figma AI on green, keyed (Pillow) | the title sign: "BRIDGE BUILDER" in steel-plate slab letters on a riveted navy girder with a hazard band, under a camelback truss; dropped onto the deck by js/screens/title-sign.js |
| `assets/images/ui/play-button-v3.webp` | 572 × 586, transparent, lossless | Figma AI on green, keyed (Pillow) | Play: a simple safety-yellow disc with a navy play triangle, a thin navy edge and a pressable lip; icon only, no text, no ring, no bolts |
| `assets/images/crew/title/{wrench,radio,builder}.webp` | ~430-500 × ~910, transparent, lossless | one Figma AI sheet of the trio on magenta, keyed and cut | the title crew on the terrace, facing the viewer, with soft contact shadows (CSS) |
| `assets/images/huddle/crew-table-v2.webp` | 1536 × 864, opaque, lossless | Figma AI (`generate_image`) | the crew's huddle: the title trio behind a long worktable on the quay, all over a camelback-truss blueprint; the canal behind them still open (no bridge yet) |
| `assets/images/huddle/head-{left,builder,right}-v2.webp` | ~300 × 330, transparent, lossless | cut from the same scene with a feathered oval (`tools/huddle_art.py`) | each speaker's head, lifted a few px while they talk (it only moves up, over its own copy, so no seam shows) |
| `assets/images/workshop/worktable.webp` | 1376 × 768, opaque, lossless | Gemini via Figma AI | the worktable under the blueprint (props at the edges, centre clear) |

No words, numbers, buttons or diagrams are baked into any image. Everything else in the lesson is SVG and CSS:
the blueprint, triangles, tape measure, protractor, buttons, tags, trays, the bridge drawing. Sounds and music
are synthesised (js/core/audio-manager.js): pencil, tape out / lock / in, protractor slide / sweep, blueprint
unfold / roll, stamp, chime, soft "not quite", the softer workshop music and a faint site ambience; effects and
music duck under the voice.

## Voice-over

Only the beaver's voice is used. 15 lines are the studio voice (Gemini TTS "Charon"); the rest were cloned
locally with Chatterbox (MIT) from his studio clips by the lesson repository's own tools (`tools/vo/` there), which
are not part of this project; `tools/vo/retake.py` runs them, read only, to re-record a line here (no online service). Every spoken line (`SPOKEN_LINES` in learning-content.js) must have a clip: a test
fails otherwise. A new clip goes in as `assets/VO/en/<key>.ogg` and `.m4a`, with its seconds in
`js/data/vo-lines.js` and its word times in `js/data/vo-word-times.js` (see [VOICEOVER.md](VOICEOVER.md)).

## QA

```sh
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/learning-model.test.js
python3 tools/qa/learning.py            # the whole lesson in headless Chrome, wrong and right paths, the help
                                        # after three tries, resizes, rapid taps; screenshots in test-results/learning/
```

URL options (review visits only, with `?debug=1` or `?dev=1`): `&lesson=L07` starts the lesson at that screen; `?qa=1` exposes `window.__learning` (state,
feedback, results, drag / miss targets, sort and label targets) for the play-through; `?vo=0` turns narration
off; `?vorate=2` speeds it.
