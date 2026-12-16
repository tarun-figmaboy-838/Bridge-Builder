"""The whole journey in one visit, with real mouse and keyboard input, the way a learner plays it.

    python3 tools/qa/journey.py [output-dir]

  title -> Play -> the opening (I01, I02, Skip intro offered) -> the crew's huddle -> the 33 lesson screens, each
  interaction played (wrong answers, 3 missed drags until the help, a wild drag, a cancelled gesture, a wrong tray,
  tap-then-tap, double taps) -> the summary's Build the bridge (pressed twice: one handoff; the lesson granted
  there) -> the crane demo once -> the six tasks (a wrong frame, a frame dropped off its spot, a wrong frame after two
  panels) -> the ending (two named keys) -> Build it again (the tasks from task 1, the lesson stays learned) -> the six
  tasks -> Start over pressed twice (one restart: the title, nothing kept) -> Play -> Skip intro during the huddle
  (L01, nothing granted) -> mute -> a jump link without ?debug=1 (ignored; Skip intro during the opening) -> with
  ?debug=1 (L08, review panel, nothing granted) -> a reload (from the start) -> ?fail=L05 (the Retry panel, then the
  screen again) -> no console error but the one fault injected on purpose.

Environment:
  SERVE=FOLDER        serve another folder (default: the project folder, which is the game)
  BROWSER=cdp         Chromium through DevTools (default; the frame watch FLASH=<dir> needs it)
         =chromium | webkit   through Playwright (WebKit is Safari's engine; see docs/QA_REPORT.md for what that is)
  VIEWPORT=1366x768   the window
  PORT=8797
Screenshots go to test-results/journey-<browser>-<serve>/ (or the output dir given).
"""
import json
import os
import shutil
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(__file__))
import learning as L          # noqa: E402
import playthrough as P       # noqa: E402
from cdp import start_static_server  # noqa: E402

PROJECT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SERVE = os.environ.get("SERVE", "")
ROOT = os.path.join(PROJECT, SERVE) if SERVE else PROJECT
BROWSER = os.environ.get("BROWSER", "cdp")
VIEWPORT = tuple(int(v) for v in os.environ.get("VIEWPORT", "1366x768").split("x"))
PORT = int(os.environ.get("PORT", 8797))
URL = f"http://127.0.0.1:{PORT}/?vo=0&vorate=4&qa=1"
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(PROJECT, "test-results", f"journey-{BROWSER}-{SERVE or 'source'}")
os.makedirs(OUT, exist_ok=True)

failures = []
L.failures = P.failures = failures            # one list: the modules' check() append here
L.OUT = P.OUT = OUT
L.GAME_URL = URL
check = L.check
EXPECTED_ERRORS = ("QA fault injected on L05",)   # the ?fail=L05 step injects exactly this one
timings = {}


def open_browser():
    if BROWSER == "cdp":
        L.DEBUG_PORT = int(os.environ.get("DEBUG_PORT", 9341))
        profile = tempfile.mkdtemp(prefix="journey-qa-")
        chrome, page = L.open_game(profile)
        window = {"width": VIEWPORT[0], "height": VIEWPORT[1], "deviceScaleFactor": 1, "mobile": False}
        page.send("Emulation.setDeviceMetricsOverride", window)
        send = page.send

        def back_to_window(method, params=None, timeout=60):
            """After a resize check, back to this run's VIEWPORT (as pw_page does), not to Chrome's own window."""
            if method == "Emulation.clearDeviceMetricsOverride":
                method, params = "Emulation.setDeviceMetricsOverride", window
            return send(method, params, timeout)
        page.send = back_to_window

        def close():
            chrome.terminate()
            shutil.rmtree(profile, ignore_errors=True)
        return page, close
    from pw_page import open_page
    page, close = open_page(BROWSER, viewport=VIEWPORT)
    page.navigate(URL, timeout=60)
    page.wait_for("!document.getElementById('loader')", timeout=60, label="loader removed")
    return page, close


def progress(page):
    return page.evaluate("window.__bridgeGame.progress()", await_promise=False)


def all_tasks_right(page, game):
    """The six tasks, each frame straight to its spot."""
    for index, correct in enumerate(P.CORRECT):
        game.wait(lambda s, i=index: s["instruction"] == P.INSTRUCTIONS[i] and s["crane"] in ("idle", "moving", "alignedWithTriangle") and len(s["options"]) == 3 and not s["platformAway"], 60, f"task {index + 1} ready")
        game.pick(correct)
        game.carry_to_socket()
        game.drop()
    return game.wait(lambda s: s["completion"], 60, "completion overlay")


def after_handoff(lesson):
    """From the crane demo to the end of the journey (called by learning.play at the handoff)."""
    page = lesson.page
    game = P.Game(page)
    game.shot = lesson.shot
    started = time.time()
    P.how_to_play(page, game)
    timings["crane demo to task 1 (s)"] = round(time.time() - started, 1)
    state, built_2 = P.tasks(page, game)
    check(progress(page)["gameCompleted"] is True, "the six tasks complete the game (and only then)")
    P.completion(page, game, state, built_2)

    # Build it again: the tasks only; the lesson stays learned and is not shown again.
    P.replay(page, game)
    granted = progress(page)
    check(granted["lessonCompleted"] is True and granted["gameCompleted"] is False, f"Build it again: the game starts over, the lesson stays learned ({granted})")
    check(page.evaluate("!document.querySelector('.workshop, .learning-backdrop, .howto-card, .title-scene')", await_promise=False), "Build it again goes straight to task 1 (no lesson, no demo, no title)")
    page.pump(0.6)
    state = all_tasks_right(page, game)
    check(progress(page)["gameCompleted"] is True, "the second run completes too")
    game.wait(lambda s: page.evaluate("!!document.querySelector('.completion__restart')", await_promise=False), 40, "the Start over key")
    page.pump(0.4)

    # Start over (pressed twice): the title once, nothing of the run kept.
    rect = page.rect(".completion__restart")
    page.click(rect["x"], rect["y"])
    page.click(rect["x"], rect["y"])
    page.wait_for("!!document.querySelector('.title-scene .start-button')", timeout=40, label="Start over: the title")
    page.pump(1.5)
    lesson.shot("start-over-title")
    granted = progress(page)
    st = page.evaluate("window.__bridgeGame.state()", await_promise=False)
    check(granted == {"lessonCompleted": False, "gameCompleted": False, "reviewMode": False, "done": []}, f"Start over: nothing of the last run is kept ({granted})")
    check(st["screen"] == "title" and st["currentLevelIndex"] == 0 and page.evaluate("document.getElementById('controls').hidden && document.querySelectorAll('#bridge .member.is-built').length === 0", await_promise=False), "Start over: the title, the bridge empty, task 1 waiting")
    check(page.evaluate("document.querySelectorAll('.title-scene').length === 1", await_promise=False), "Start over pressed twice: one title")

    # Play again; Skip intro during the huddle.
    page.click_selector(".start-button")
    page.wait_for("!!document.querySelector('.ws-huddle')", timeout=60, label="the huddle")
    page.wait_for("(() => { const b = document.querySelector('.skip-intro'); return !!b && !b.disabled && +getComputedStyle(b).opacity > 0.95; })()", timeout=20, label="Skip intro in the huddle")
    page.click_selector(".skip-intro")
    lesson.wait(lambda s: s["id"] == "L01" and s["state"] not in ("ENTERING",), 40, "Skip intro (huddle) lands on L01")
    page.pump(0.8)
    lesson.shot("skip-intro-huddle-L01")
    check(page.evaluate("!!document.querySelector('.workshop.is-up') && !document.querySelector('.ws-huddle') && !document.querySelector('.skip-intro')", await_promise=False), "Skip intro from the huddle: the workshop ready on L01, the key gone")
    check(not progress(page)["lessonCompleted"], "Skip intro grants nothing")

    # Mute, the jump links and a reload (learning.after_lesson).
    L.after_lesson(lesson)


def retry_step(lesson):
    """A screen that fails shows Retry (not a silent skip); Try again plays it again and the lesson goes on."""
    page = lesson.page
    L.open_at(page, URL + "&debug=1&lesson=L05&fail=L05")
    page.click_selector(".start-button")
    page.wait_for("!!document.querySelector('.ws-retry .ws-retry__button')", timeout=60, label="the Retry panel")
    page.pump(0.6)
    lesson.shot("retry-panel")
    st = lesson.state()
    check(st["id"] == "L05" and st["state"] == "ERROR", f"a failing screen stops on Retry: it does not move on ({st['id']}, {st['state']})")
    check(page.evaluate("window.__bridgeGame.state().learningError", await_promise=False) == "L05", "the failure is recorded (learningError L05)")
    text = page.evaluate("document.querySelector('.ws-retry').innerText", await_promise=False)
    check("Try again" in text and "stuck" in text, f"the Retry panel says what happened and offers Try again ({text!r})")
    for _ in range(2):
        try:
            page.click_selector(".ws-retry__button")
        except RuntimeError:
            break
    L.answer(lesson, "L05")
    page.pump(0.6)
    lesson.shot("retry-L05-again")
    st = lesson.state()
    check(st["results"].get("L05", {}).get("correct") is True and page.evaluate("window.__bridgeGame.state().learningError", await_promise=False) is None, f"Try again plays L05 again and it can be answered ({st['results'].get('L05')})")


def run():
    server = start_static_server(ROOT, PORT)
    time.sleep(0.8)
    started = time.time()
    page, close = open_browser()
    lesson = L.Lesson(page)
    try:
        game = P.Game(page)
        game.shot = lesson.shot
        P.title_checks(page, game)
        page.evaluate(P.RECORDER_JS, await_promise=False)
        timings["Play to the blueprint (s, at the test's 4x reading speed, no narration)"] = round(L.hook(lesson), 1)
        lines = page.evaluate("window.__lines", await_promise=False)
        check(lines[:2] == ["We've got a bridge to build!", "We'll use these triangular frames to build it."], f"the opening: the operator's two lines first ({lines[:2]})")
        L.play(lesson, on_handoff=after_handoff)
        retry_step(lesson)
    except Exception as error:
        failures.append(f"exception: {error}")
        print("  EXCEPTION", error)
        try:
            lesson.shot("failure")
        except Exception:
            pass
    finally:
        problems = [c for c in page.console if c[0] in ("error", "warning") and not any(e in c[1] for e in EXPECTED_ERRORS)]
        print("console errors/warnings:", problems)
        print("exceptions:", page.errors)
        check(not problems and not page.errors, "no console errors or warnings (the one injected fault aside)")
        close()
        server.terminate()
    elapsed = time.time() - started
    summary = {"browser": BROWSER, "served": SERVE or "source", "viewport": "x".join(map(str, VIEWPORT)), "seconds": round(elapsed),
               "failures": failures, "timings": timings, "checks_failed": len(failures)}
    with open(os.path.join(OUT, "summary.json"), "w") as handle:
        json.dump(summary, handle, indent=1)
    print(f"\n{len(failures)} failure(s) in {elapsed:.0f}s; timings {timings}")
    for failure in failures:
        print(" -", failure)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(run())
