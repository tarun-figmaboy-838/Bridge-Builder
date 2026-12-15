# Bridge Builder: Triangles

One web game for learners: the beaver crew's bridge site, a short opening, the complete triangle lesson (33 screens) on the site's worktable, then the crane, six building tasks and the finished bridge. It integrates two earlier projects: the lesson (`learning-triangle`) and the building game (`BEAVAR-BUILDER`). Both source repositories are unchanged.

It is plain HTML, CSS and JavaScript and runs 100% offline. Everything loads from this folder by relative path: GSAP is vendored, the pictures, narration and text are local, and nothing is fetched from another host.

## Play it

- **From the production build:** open `dist/index.html` straight from disk, or serve `dist/`:
  ```sh
  python3 -m http.server 8787 --directory dist   # then http://127.0.0.1:8787/
  ```
- **From source:** serve the project root the same way. `index.html` loads `js/game.bundle.js`, the bundle of `js/`.

The journey is: Title → Play → the opening at the site and the crew's huddle (about 25 s; **Skip intro** goes straight to the lesson) → the 33 lesson screens → *Build the bridge* → one crane demo → the six tasks → the finished bridge. The ending offers **Build it again** (the six tasks again; the lesson stays learned) and **Start over** (the whole journey from the title). Nothing is saved on the device, so a reload starts from the title.

## Build

```sh
python3 tools/build.py        # js/ → js/game.bundle.js, locales/locales.json → locales/locales.js (run after any JS or text change)
python3 tools/build_dist.py   # the production build in dist/ (runs build.py first)
```

`build_dist.py` ships only what the game uses:
- scripts minified, with content-hashed names;
- one stylesheet;
- PNG sprites as WebP, and the canal as AVIF with a WebP fallback;
- oversized art re-encoded, each picture measured against its source (luma PSNR and SSIM floors);
- both narration formats;
- the text.

It then checks that every referenced file exists and that nothing names an outside URL. It writes `docs/build-report.json` (sizes and quality per picture). Add `--compare DIR` to save a visual crop comparison of every re-encoded picture.

Needs Python 3 with Pillow (WebP and AVIF support), numpy and scipy (`pip3 install pillow numpy scipy`). Nothing is downloaded at build or run time.

## Deploy

Vercel serves `dist/` as committed: `vercel.json` sets no build command and `outputDirectory: dist`. Hashed scripts and styles are cached for a year, pictures and narration for a week, and the page and the text are never cached. Run `tools/build_dist.py` and commit `dist/` before deploying.

## Tests

```sh
node tests/journey.test.js          # order, completion guard, review never grants, resets, query audit, screen-manager races
node tests/learning-model.test.js   # triangle classification (isosceles = exactly two equal sides), geometry vs evidence
node tests/level-data.test.js       # the six tasks and their frames
node tests/voice-queue.test.js      # the bounded narration queue: dedupe, cancel, eviction, revoke
node tests/offline.test.js          # no outside URL, every text key and file present (add `dist` to audit the build)
```

The first four tests also run under JavaScriptCore (`jsc -m tests/<name>.test.js`), the engine behind Safari.

Browser QA (Python with Playwright and its Chromium and WebKit):

```sh
python3 tools/qa/journey.py                                     # the whole journey with real input (SERVE=dist, BROWSER=webkit)
python3 tools/qa/scenarios.py --browser webkit --serve dist     # viewports, mute, autoplay, hide, input release, reduced motion, no WebGL, offline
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
| `index.html` | the page |
| `css/` | styles (tokens, base, layout, components, gameplay, animations, learning, responsive) |
| `js/` | `app.js` (the shell), `core/` (screens, state, camera, input, audio, voice, progress), `screens/`, `learning/` (the lesson), `gameplay/`, `data/`, `libs/gsap.min.js`, `i18n.js`, `boot.js` |
| `locales/` | every visible and spoken line, by key (`locales.json`) |
| `assets/` | `images/` by subject, `VO/en/<key>.ogg` and `.m4a` (narration) |
| `tools/` | build scripts, QA scripts (`tools/qa/`), the art and voice tools inherited from the source projects |
| `tests/` | unit tests (Node and JavaScriptCore) |
| `docs/` | `INTEGRATION_REPORT.md`, `QA_REPORT.md`, `PERFORMANCE_REPORT.md`, `ASSET_MAP.md`, `LEARNING.md`, `VOICEOVER.md`, `ASSETS.md`, `screenshots/` |
