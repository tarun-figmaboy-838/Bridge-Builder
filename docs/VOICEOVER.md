# Voice-over

Every spoken line has one recorded clip, named by its text key: `assets/VO/en/<key>.ogg` (Ogg Opus) and `assets/VO/en/<key>.m4a` (AAC). The English text is in `locales/locales.json` under the same key, so a line and its clip can never drift apart. Both source projects' clips were kept as recorded, renamed to their keys, with byte-identical duplicates merged (the full record is `docs/vo-map.json`), except the lines re-recorded on 16 Dec 2026 (see **Re-recorded** below).

111 clips: 3.04 MB as Ogg, 3.88 MB as AAC. A browser downloads only one format.

**Formats.** The page plays the Ogg where the browser plays Opus. The production page is marked `<html data-vo-ogg>` and the voice manager checks `canPlayType`. Elsewhere, such as Safari, it plays the AAC. MP3 is not shipped: every target browser plays one of the two. This deviates from the localisation skill's `.webm`: Ogg Opus and AAC are what the two source projects had recorded and verified, and `.webm` would have meant re-encoding them all.

| File | What it is |
|---|---|
| `js/data/vo-lines.js` | the clip manifest: key → seconds, speaker |
| `js/data/vo-word-times.js` | when each word starts, by key (word-by-word captions and cues) |
| `js/core/voice-manager.js` | the one narration player |

**How the game uses them**
- **One player and a bounded queue.** One narration player for the whole journey, with a bounded, deduplicated prefetch queue: up to 3 clips ahead, one download at a time, at most 10 clips cached. Old clips are evicted and their blob URLs revoked. Nothing is fetched while muted or when opened from disk.
- **Lookup.** A line is found by its key. A line without a clip, or any line with `?vo=0`, is shown as a caption on its own timing.
- **Failure.** A clip that cannot play falls back to the captions and their timing: the journey never waits on audio.
- **Sound mix.** Sound effects and music duck under the voice.
- **Pause and resume.** Narration pauses while the page is hidden or the turn-the-device card is up, and the captions resume in step.

The lesson's recording tools (local voice clone, pause tightening, word timing) stay in the lesson repository. `tools/vo/retake.py` runs them from there, read only, to record or re-record a line here: see **Re-recorded** below. A new clip needs to be saved as `assets/VO/en/<key>.ogg` and `.m4a`, with its seconds in `vo-lines.js` and its word times in `vo-word-times.js`; the tool does all three.

## Re-recorded

On 16 Dec 2026 these lines were recorded again on this Mac with `tools/vo/retake.py`: Chatterbox (MIT) clones the
same voice from the same studio clips as the lesson's other cloned lines; no online service (ElevenLabs is not used).
Each line got several takes; local Whisper transcribed every take, a pause inside a joined word ("acute ... angled")
was cut to 70 ms, and the take kept says the line word for word (one L14 take said "acute-angled triangled
triangle" and was dropped). A re-recorded clip has a version `v` in `vo-lines.js`: its URL carries `?v=`, so a
browser that kept the old clip fetches the new one.

A take is scaled to peak at 0.89 of full scale before it is encoded, so loud words do not clip. `retake.py --tighten KEY`
shortens a long pause between sentences in a clip already recorded (to 0.45 s), and `retake.py --times KEY` only re-times
its caption words; `retake.py --start-at KEY MS` keeps a clip from MS on (the word before it dropped); none of these
loads the voice model.

| Key | What changed |
|---|---|
| `huddleTypes` | new: the builder's answer before "Let's study them." (user, 16 Dec); recorded again kept under full scale, so the peaks no longer clip |
| `huddleStudy` | was "No! Let's study them."; the "No!" moved to huddleTypes |
| `cfu01Success` | said as a cheer (pitch range 12.4 → 16.8 semitones) |
| `recapLineAcute` | "Acute-angled" was swallowed (Whisper heard only the rule); said in full, no pause |
| `recapLineObtuse` | "Obtuse" sounded like "Optus", with a long pause; said in full; recorded again kept under full scale, so the peaks no longer clip |
| `recapLineScalene` | "Scalene" sounded like "scaling"; recorded again kept under full scale, so the peaks no longer clip |
| `l14Narration` | a 0.2 s pause inside "acute-angled" (the name tag's line) cut out |
| `r02Narration` | the pauses inside "acute-angled", "right-angled" and "obtuse-angled" cut out; recorded again kept under full scale, so the peaks no longer clip |
| `fbLengths` | "lengths" sounded like "lens" |
| `huddlePlan` | "team" sounded like "Ting"; recorded again kept under full scale, so the peaks no longer clip |
| `hintMissedSpot` | new: the water-miss line in the game (narrator), had no clip; "Splash!" cut from its start (the splash is the sound effect), so it says "Drop it on the glowing spot." |
| `l20Prompt` | was "What type is this triangle by its angles?"; now matches L19's "What type of triangle is this by its sides?" |
| `completeBanner` | a 0.9 s pause after "Excellent work!" tightened to 0.45 s |
| `l13Narration` | a 1.1 s pause between the sentences tightened to 0.45 s |
| `l19Right` | a 1.0 s pause after "That's correct!" tightened to 0.45 s |
| `l20Right` | a 0.9 s pause after "That's correct!" tightened to 0.45 s |
| `recapLineEquilateral` | a 0.9 s pause after "Equilateral." tightened to 0.45 s |

## Dropped

- 'Great work! Now you can tell every triangle apart.' (lesson `vo117.m4a`): the standalone lesson ending (LEARNING_COPY.done); the integrated journey goes on to the game instead.

## All clips

| Key | Speaker | Line | s | From |
|---|---|---|---|---|
| `cfu01Narration` | builder | Sort the triangles. | 1.77 | lesson:vo032.m4a |
| `cfu01Success` | builder | Great job! You sorted all the triangles. | 3.57 | re-recorded 16 Dec 2026 (v3) |
| `cfu02Assisted` | builder | Two equal sides make it isosceles. | 3.39 | lesson:vo111.m4a |
| `cfu02Narration` | builder | Drag any vertex to make this an isosceles triangle. | 4.43 | lesson:vo085.m4a |
| `cfu02Success` | builder | Great! This triangle is isosceles. | 3.6 | lesson:vo035.m4a |
| `cfu03Narration` | builder | Which of these are acute-angled triangles? | 3.86 | lesson:vo044-v2.m4a |
| `cfu03Success` | builder | That's correct! These two have only acute angles. | 4.43 | lesson:vo096.m4a |
| `cfu03Wrong` | builder | Not quite. An acute-angled triangle has all three angles less than 90°. | 7.1 | lesson:vo097-v2.m4a |
| `cfu04Assisted` | builder | One 90° angle makes it right-angled. | 3.64 | lesson:vo114.m4a |
| `cfu04Narration` | builder | Drag any vertex to make this a right-angled triangle. | 5.39 | lesson:vo098.m4a |
| `cfu04Success` | builder | That's correct! A triangle with one 90° angle is a right-angled triangle. | 6.6 | lesson:vo099-v2.m4a |
| `cfu05Narration` | builder | Classify the triangle. | 2.02 | lesson:vo052.m4a |
| `cfu05Success` | builder | Correct! This triangle is scalene and obtuse-angled. | 5.3 | lesson:vo053.m4a |
| `cfu06Narration` | builder | Label each triangle by its sides and its angles. | 4.35 | lesson:vo102.m4a |
| `completeBanner` | narrator | Excellent work! Our bridge is complete. | 3 | pause tightened 16 Dec 2026 (v2) |
| `completeBuilderLine` | builder | The bridge is complete! Now the people of both towns can visit each other! | 6.69 | game:vo143.m4a |
| `completeCheer` | narrator | BRIDGE BUILT! Great work, Engineer! | 2.98 | game:vo142.m4a |
| `fbAngles` | builder | Not quite. Compare each angle with 90°. | 4.28 | lesson:vo090.m4a |
| `fbAssist` | builder | Let me show you. | 1.26 | lesson:vo107.m4a |
| `fbBoth` | builder | Not quite. Check its sides and angles again. | 4.15 | lesson:vo103.m4a |
| `fbCorrect` | builder | That's correct! | 1.63 | lesson:vo089.m4a |
| `fbLengths` | builder | Not quite. Look at the three lengths again. | 3.45 | re-recorded 16 Dec 2026 (v2) |
| `fbRetry` | builder | Not quite. Try again. | 2.31 | lesson:vo106.m4a |
| `gameCorrect` | narrator | Great choice! | 1.39 | game:vo139.m4a |
| `gameIncorrect` | narrator | That frame does not fit. | 2.25 | game:vo140.m4a |
| `hintMissedSpot` | narrator | Drop it on the glowing spot. | 2.06 | recorded 16 Dec 2026 (v4) |
| `howToPlayIntro` | narrator | Use the crane to pick the triangle we need and place it on the bridge. | 5 | game:vo132.m4a |
| `howToPlayStepMove` | narrator | Move the crane | 1.37 | game:vo133.m4a |
| `howToPlayStepPick` | narrator | Pick the triangle | 1.51 | game:vo134.m4a |
| `howToPlayStepPlace` | narrator | Place it on the bridge | 1.7 | game:vo135.m4a |
| `huddleFull` | left | Wow, it's full of triangles! | 2.78 | lesson:vo119.m4a |
| `huddlePlan` | builder | Here's the plan for our bridge, team. | 3.14 | re-recorded 16 Dec 2026 (v3) |
| `huddleSame` | right | Are all the triangles the same? | 2.14 | lesson:vo120.m4a |
| `huddleStudy` | builder | Let's study them. | 1.63 | re-recorded 16 Dec 2026 (v2) |
| `huddleTypes` | builder | No! They're all different types. | 3.24 | recorded 16 Dec 2026 (v3) |
| `introBridge` | builder | We've got a bridge to build! | 1.88 | lesson:vo115.m4a |
| `introFrames` | builder | We'll use these triangular frames to build it. | 4.13 | lesson:vo116.m4a |
| `l01Narration` | builder | This is a triangle. | 2.24 | lesson:vo022.m4a |
| `l02Narration` | builder | A closed shape with 3 straight sides is called a triangle. | 4.96 | lesson:vo023.m4a |
| `l03Narration` | builder | Triangles can be of different types. Let's explore them! | 3.92 | lesson:vo024.m4a |
| `l04Narration` | builder | Let's measure the sides of this triangle. | 3.08 | lesson:vo025.m4a |
| `l05Prompt` | builder | What do you notice about the sides? | 2.56 | lesson:vo026.m4a |
| `l05Right` | builder | That's correct! All three sides are different. | 3.75 | lesson:vo072.m4a |
| `l06Narration` | builder | A triangle with three unequal sides is called a scalene triangle. | 5.08 | lesson:vo074.m4a |
| `l07Assisted` | builder | Now two sides are equal. | 2.18 | lesson:vo077.m4a |
| `l07Explain` | builder | I moved this vertex until two sides had the same length. | 3.89 | lesson:vo109.m4a |
| `l07Instruction` | builder | Drag any vertex to make two sides equal. | 3.76 | lesson:vo065.m4a |
| `l07Narration` | builder | What if two sides of this triangle were equal? | 3.63 | lesson:vo075.m4a |
| `l07Success` | builder | Great job! Now two sides are equal. | 4.22 | lesson:vo076.m4a |
| `l08Narration` | builder | A triangle with exactly two equal sides is called an isosceles triangle. | 6.39 | lesson:vo078.m4a |
| `l09Assisted` | builder | Now all three sides are equal. | 3.15 | lesson:vo083.m4a |
| `l09Explain` | builder | I moved this vertex until all three sides had the same length. | 5.66 | lesson:vo110.m4a |
| `l09FindOut` | builder | Let's find out. | 1.68 | lesson:vo080.m4a |
| `l09Instruction` | builder | Drag a vertex to make all three sides equal. | 4.33 | lesson:vo081.m4a |
| `l09Narration` | builder | What if all three sides of the triangle were equal? | 3.97 | lesson:vo079.m4a |
| `l09Success` | builder | Amazing work! All three sides are equal. | 3.89 | lesson:vo082.m4a |
| `l10Narration` | builder | A triangle with all three sides equal is called an equilateral triangle. | 6.28 | lesson:vo031.m4a |
| `l11Narration` | builder | Let's measure them. | 1.61 | lesson:vo088.m4a |
| `l12Prompt` | builder | What do you notice about the angles? | 2.89 | lesson:vo037.m4a |
| `l13Narration` | builder | All three angles are less than 90°. So they are acute angles. | 6.46 | pause tightened 16 Dec 2026 (v2) |
| `l14Narration` | builder | A triangle which has 3 acute angles is called an acute-angled triangle. | 7.13 | re-recorded 16 Dec 2026 (v3) |
| `l15Assisted` | builder | Now one angle is 90°. | 3.27 | lesson:vo092.m4a |
| `l15Explain` | builder | I moved this vertex until one corner became a square corner. | 4.54 | lesson:vo112.m4a |
| `l15Instruction` | builder | Drag any vertex to make any angle 90°. | 4.1 | lesson:vo122.m4a |
| `l15Narration` | builder | Can you make one angle exactly 90°? | 4.47 | lesson:vo040.m4a |
| `l15Success` | builder | Great job! You made a 90° angle. | 3.7 | lesson:vo091.m4a |
| `l16Narration` | builder | A triangle with one angle equal to 90° is called a right-angled triangle. | 6.38 | lesson:vo041-v2.m4a |
| `l17Assisted` | builder | Now one angle is greater than 90°. | 3.89 | lesson:vo094.m4a |
| `l17Explain` | builder | I moved this vertex until one corner opened wider than 90°. | 5.57 | lesson:vo113.m4a |
| `l17Instruction` | builder | Drag any vertex to make any angle obtuse. | 3.94 | lesson:vo068.m4a |
| `l17Narration` | builder | What if one of the angles were obtuse? | 2.79 | lesson:vo042-v2.m4a |
| `l17Success` | builder | Great job! That angle is greater than 90°. | 4.67 | lesson:vo093.m4a |
| `l18Narration` | builder | A triangle with one angle greater than 90° is called an obtuse-angled triangle. | 6.85 | lesson:vo043.m4a |
| `l19Prompt` | builder | What type of triangle is this by its sides? | 4.14 | lesson:vo048.m4a |
| `l19Right` | builder | That's correct! Two sides are equal. | 3.25 | pause tightened 16 Dec 2026 (v2) |
| `l20Prompt` | builder | What type of triangle is this by its angles? | 3.92 | re-recorded 16 Dec 2026 (v2) |
| `l20Right` | builder | That's correct! One angle is 90°. | 4.02 | pause tightened 16 Dec 2026 (v2) |
| `l21Narration` | builder | This triangle is both isosceles and right-angled. | 4.8 | lesson:vo050.m4a |
| `l22Narration` | builder | So a triangle can be classified by both its sides and its angles. | 6.41 | lesson:vo051.m4a |
| `needAcute` | narrator | We need an acute-angled triangle. | 2.8 | game:vo129.m4a |
| `needEquilateral` | narrator | We need an equilateral triangle. | 2.88 | game:vo127.m4a |
| `needIsosceles` | narrator | We need an isosceles triangle. | 2.35 | game:vo126.m4a |
| `needObtuse` | narrator | We need an obtuse-angled triangle. | 3.43 | game:vo131.m4a |
| `needRight` | narrator | We need a right-angled triangle. | 2.44 | game:vo130.m4a |
| `needScalene` | narrator | We need a scalene triangle. | 2.5 | game:vo128.m4a |
| `observeAcute` | narrator | This is an acute-angled triangle. | 3.27 | game:vo123.m4a |
| `observeEquilateral` | narrator | This is an equilateral triangle. | 2.76 | game:vo120.m4a |
| `observeIsosceles` | narrator | This is an isosceles triangle. | 2.81 | game:vo121.m4a |
| `observeObtuse` | narrator | This is an obtuse-angled triangle. | 3.13 | game:vo125.m4a |
| `observeRight` | narrator | This is a right-angled triangle. | 2.56 | game:vo124.m4a |
| `observeScalene` | narrator | This is a scalene triangle. | 2.31 | game:vo122.m4a |
| `r01Narration` | builder | Based on the lengths of its sides, a triangle can be scalene, isosceles or equilateral. | 6.56 | lesson:vo084.m4a |
| `r02Narration` | builder | Based on its angles, a triangle can be acute-angled, right-angled or obtuse-angled. | 6.53 | re-recorded 16 Dec 2026 (v4) |
| `recapClosing` | builder | A triangle can be classified by both its sides and its angles. | 5.25 | lesson:vo063.m4a |
| `recapLineAcute` | builder | Acute-angled. All angles are less than 90°. | 4.35 | re-recorded 16 Dec 2026 (v3) |
| `recapLineEquilateral` | builder | Equilateral. All three sides are equal. | 3.77 | pause tightened 16 Dec 2026 (v2) |
| `recapLineIsosceles` | builder | Isosceles. Two sides are equal. | 3.3 | lesson:vo058.m4a |
| `recapLineObtuse` | builder | Obtuse-angled. One angle is greater than 90°. | 4.44 | re-recorded 16 Dec 2026 (v4) |
| `recapLineRight` | builder | Right-angled. One angle is 90°. | 4.27 | lesson:vo061.m4a |
| `recapLineScalene` | builder | Scalene. All sides are different. | 2.96 | re-recorded 16 Dec 2026 (v4) |
| `recapNarration` | builder | Let's summarise what we learned. | 2.49 | lesson:vo056.m4a |
| `summaryBuild` | builder | Now you know them all. Let's build the bridge! | 3.94 | lesson:vo105.m4a |
| `summaryFrames` | builder | Bridges are built from triangle frames. | 3.57 | lesson:vo104.m4a |
| `t01Angles` | builder | But what about their angles? | 1.93 | lesson:vo087.m4a |
| `t01Narration` | builder | We learnt about the types of triangles based on their sides. | 4.31 | lesson:vo086.m4a |
| `task1Instruction` | narrator | Choose the isosceles triangle. | 2.33 | game:vo021.m4a |
| `task2Instruction` | narrator | Choose an equilateral triangle. | 2.77 | game:vo137.m4a |
| `task3Instruction` | narrator | Choose a scalene triangle. | 2.36 | game:vo117.m4a |
| `task4Instruction` | narrator | Choose an acute-angled triangle. | 3.1 | game:vo138.m4a |
| `task5Instruction` | narrator | Choose a right-angled triangle. | 2.6 | game:vo118.m4a |
| `task6Instruction` | narrator | Choose an obtuse-angled triangle. | 3.24 | game:vo119.m4a |
