# Bridge Builder: Triangles

One web game for learners: the beaver crew's bridge site, a short opening, the complete triangle lesson (33 screens) on the site's worktable, then the crane, six building tasks and the finished bridge. It integrates two earlier projects: the lesson (`learning-triangle`) and the building game (`BEAVAR-BUILDER`). Both source repositories are unchanged.

It is plain HTML, CSS and JavaScript and runs 100% offline. Everything loads from this folder by relative path: GSAP is vendored, the pictures, narration and text are local, and nothing is fetched from another host.

## Play it

Open `index.html` straight from disk, or serve the folder:

```sh
python3 -m http.server 8787   # then http://127.0.0.1:8787/
```

The project folder is the game: there is no separate build copy. `index.html` loads `js/build/game.<hash>.js` (the minified bundle of `js/`) and `css/build/app.<hash>.css`.

The journey is: Title (the sign drops with its comic iron clang, then Play pops up; where the browser holds sound back, a **Tap to start** first, so the drop is heard) → Play → the opening at the site and the crew's huddle (about 25 s; **Skip intro** goes straight to the lesson) → the 33 lesson screens → *Build the bridge* → one crane demo → the six tasks → the finished bridge. The ending offers **Build it again** (the six tasks again; the lesson stays learned) and **Start over** (the whole journey from the title). Nothing is saved on the device, so a reload starts from the title.

## Build

```sh
python3 tools/build.py   # run after any change in js/, css/ or locales/ (takes a fraction of a second)
```

It writes the minified game (`js/build/`), one minified stylesheet (`css/build/`), `locales/locales.js` and the water texture's data-URL scripts, points `index.html` at the new files, then checks that every referenced file exists, that no PNG or outside URL is named, and records sizes in `docs/build-report.json`. Commit what it writes.

**Pictures** are stored already optimized (WebP, plus AVIF for the three large backdrops). To add or replace art, start from the full-quality original:

```sh
python3 tools/optimize_image.py ORIGINAL.png assets/images/<folder>/<name>.webp [--width N] [--avif] [--lossless]
```

It keeps the lowest quality that still measures visually identical to the original (luma PSNR ≥ 42 dB, SSIM ≥ 0.965). The full-quality originals of today's art, and the tools that made the sprite sheets, are in the two source repositories. Needs Python 3 with Pillow (WebP and AVIF), numpy and scipy (`pip3 install pillow numpy scipy`). Nothing is downloaded at build or run time.

## Deploy

Vercel serves the project folder as committed: `vercel.json` sets no build command and `outputDirectory: "."`, and `.vercelignore` leaves out `tools/`, `tests/` and `docs/`. The hashed game and stylesheet are cached for a year, pictures and narration for a week; the page, the text and the small loader scripts are always revalidated. Run `tools/build.py` and commit before deploying.

## Tests

```sh
node tests/journey.test.js          # order, completion guard, review never grants, resets, query audit, screen-manager races
node tests/learning-model.test.js   # triangle classification (isosceles = exactly two equal sides), geometry vs evidence
node tests/level-data.test.js       # the six tasks and their frames
node tests/voice-queue.test.js      # the bounded narration queue: dedupe, cancel, eviction, revoke
node tests/offline.test.js          # no outside URL, every text key and file present
```

The first four tests also run under JavaScriptCore (`jsc -m tests/<name>.test.js`), the engine behind Safari.

Browser QA (Python with Playwright and its Chromium and WebKit):

```sh
python3 tools/qa/journey.py                                     # the whole journey with real input (BROWSER=cdp|chromium|webkit)
python3 tools/qa/scenarios.py --browser webkit                 # viewports, mute, autoplay, hide, input release, reduced motion, no WebGL, offline
python3 tools/qa/perf.py load|hook|frames|cycles                # performance (see docs/PERFORMANCE_REPORT.md)
```

## Address options (testing and review only)

A learner's visit ignores every jump. These are honoured only with `?debug=1` (manual review mode, with the review panel) or `?dev=1` (developer panel). A review visit never grants the lesson.

| Option | Effect |
|---|---|
| `?debug=1&lesson=L12` | open the lesson on a screen (review panel: list, Back, Next) |
| `?dev=1&start=how-to-play` / `&task=3` | open the crane demo, or the tasks at task 3 |
| `?qa=1` | read-only state hooks for the QA scripts; `&fail=L05` makes that screen fail once (Retry) |
| `?vo=0`, `?vorate=4` | narration off / read faster (testing) |
| `?lan=xx` | a language from `locales/locales.json` (English only for now) |

## Layout

| Folder | Contents |
|---|---|
| `index.html` | the page (its build links are kept current by `tools/build.py`) |
| `css/` | styles (tokens, base, layout, components, gameplay, animations, learning, responsive); `build/` the joined, minified stylesheet |
| `js/` | `app.js` (the shell), `core/` (screens, state, camera, input, audio, voice, progress), `screens/`, `learning/` (the lesson), `gameplay/`, `data/`, `libs/gsap.min.js`, `i18n.js`, `boot.js`; `build/` the minified game |
| `locales/` | every visible and spoken line, by key (`locales.json`) |
| `assets/` | `images/` by subject (optimized WebP / AVIF), `VO/en/<key>.ogg` and `.m4a` (narration) |
| `tools/` | `build.py`, `optimize_image.py`, `write_asset_map.py`, QA scripts (`tools/qa/`), the migration record (`tools/migration/`) |
| `tests/` | unit tests (Node and JavaScriptCore) |
| `docs/` | `INTEGRATION_REPORT.md`, `QA_REPORT.md`, `PERFORMANCE_REPORT.md`, `ASSET_MAP.md`, `LEARNING.md`, `VOICEOVER.md`, `ASSETS.md` |
