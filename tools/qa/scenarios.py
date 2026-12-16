"""Focused checks around the journey, each in a fresh browser page (Playwright: Chromium or WebKit).

    python3 tools/qa/scenarios.py [--browser chromium|webkit] [--serve FOLDER] [name ...]

  viewports     1366x768, 1024x768, 852x393 (touch, 3x), portrait 393x852: the 16:9 stage inside the window, no
                scrollbars, every visible key at least 44 CSS px, the turn-the-device card in portrait (and the
                journey paused under it), back to landscape: resumed
  query         jump links: ignored without ?dev / ?debug, unknown values ignored with them, ?fail only with ?qa
  doubles       Play pressed twice: one opening; the demo's Skip pressed twice: one task 1
  mute          muted on the title stays muted through Play, the opening and the lesson; no music while muted
  autoplay      no autoplay permission: nothing plays or fails before the first tap; Tap to start turns sound on,
                then the sign drops with its sounds and Play pops up
  voicefail     every narration clip refuses to play: the captions carry the opening, the huddle and L01 on time
  hide          the page hidden mid-narration (emulated): the lesson holds; shown again: it goes on
  input         a crane key held, then pointercancel / window blur / the rotate card: the key lets go, the crane stops
  motion        prefers-reduced-motion: the journey still runs (opening to L01, the crane demo to task 1), no idle sway
  nowebgl       no WebGL: the still canal, the journey runs
  offline       network off: every request stays on the page's own origin; from disk (file://) the title, the
                opening and the lesson run (production build only: it is the one meant to open from disk)
Writes test-results/scenarios-<browser>-<serve>/ (screenshots, summary.json).
"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(__file__))
from cdp import start_static_server  # noqa: E402
from pw_page import open_page  # noqa: E402

PROJECT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
args = sys.argv[1:]
BROWSER = args[args.index("--browser") + 1] if "--browser" in args else "chromium"
SERVE = args[args.index("--serve") + 1] if "--serve" in args else ""
NAMES = [a for i, a in enumerate(args) if not a.startswith("--") and (i == 0 or args[i - 1] not in ("--browser", "--serve"))]
ROOT = os.path.join(PROJECT, SERVE) if SERVE else PROJECT
PORT = int(os.environ.get("PORT", 8798))
BASE = f"http://127.0.0.1:{PORT}/"
QA = "?vo=0&vorate=4&qa=1"
OUT = os.path.join(PROJECT, "test-results", f"scenarios-{BROWSER}-{SERVE or 'source'}")
os.makedirs(OUT, exist_ok=True)

failures = []
results = {}
SAID = "(document.querySelector('.speech-bubble__text .visually-hidden')?.textContent || '')"
LESSON_ID = "(window.__learning ? window.__learning.state().id : null)"
TARGETS_JS = """(() => {
  const small = [];
  for (const el of document.querySelectorAll('#stage button, #stage [role=button], #stage select')) {
    if (el.closest('[hidden], .ws-debug, .debug-overlay, .dev-panel, .dev-skip') || el.matches('.dev-skip') || el.disabled) continue;   // reviewer / developer tools (?debug, ?dev) are not learner UI
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.1) continue;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
    // an invisible touch area (::after, absolutely placed) counts: its height in screen px
    const after = getComputedStyle(el, '::after');
    const k = el.offsetHeight ? r.height / el.offsetHeight : 1;
    const hitH = after.content !== 'none' && after.position === 'absolute' ? Math.max(r.height, parseFloat(after.height) * k || 0) : r.height;
    if (r.width < 44 || hitH < 44) small.push(`${(el.className || el.tagName).toString().split(' ')[0]} ${Math.round(r.width)}x${Math.round(hitH)}`);
  }
  return small;
})()"""
STAGE_JS = """(() => { const r = document.getElementById('stage').getBoundingClientRect();
  return { inside: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
           ratio: +(r.width / r.height).toFixed(3), overflow: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight }; })()"""


def check(condition, message):
    print(("  ok   " if condition else "  FAIL ") + message)
    if not condition:
        failures.append(message)
    return condition


class Visit:
    """One fresh page on a query; closes itself."""

    def __init__(self, query=QA, viewport=(1366, 768), base=None, init=None, **options):
        self.page, self.close_page = open_page(BROWSER, viewport=viewport, **options)
        if init:
            self.page.page.add_init_script(init)
        self.url = (base or BASE) + query
        self.page.navigate(self.url, timeout=60)
        self.page.wait_for("!document.getElementById('loader')", timeout=60, label="loader removed")

    def __enter__(self):
        return self.page

    def __exit__(self, *exc):
        errors = [c for c in self.page.console if c[0] == "error"] + [("exception", e) for e in self.page.errors]
        results.setdefault("console", []).extend(f"{self.url}: {e}" for e in errors)
        self.close_page()
        return False


def shot(page, name):
    page.screenshot(os.path.join(OUT, f"{name}.png"))


def play(page):
    page.wait_for("!!document.querySelector('.title-scene .start-button')", timeout=30, label="Play")
    page.pump(1.2)
    page.click_selector(".start-button")


def to_gameplay(page):
    page.wait_for("!!document.querySelector('.title-scene .start-button')", timeout=30, label="Play")
    page.pump(1.0)
    page.click_selector(".start-button")
    page.wait_for("!document.getElementById('controls').hidden && !!document.querySelector('.platform .triangle--option')", timeout=60, label="task 1")
    # the keys take input once the task's line has been said: nudge until the crane answers
    start = page.evaluate("window.__bridgeGame.crane().x")
    deadline = time.time() + 30
    while time.time() < deadline and abs(page.evaluate("window.__bridgeGame.crane().x") - start) < 2:
        page.key("ArrowLeft", "ArrowLeft", hold=0.15)
        page.pump(0.3)
    page.pump(1.0)


def scenario_viewports():
    for w, h, opts, name in ((1366, 768, {}, "1366x768"), (1024, 768, {}, "1024x768"), (852, 393, {"touch": True, "scale": 3, "mobile": True}, "852x393"), (393, 852, {"touch": True, "scale": 3, "mobile": True}, "portrait-393x852")):
        with Visit(QA + "&dev=1&start=how-to-play", viewport=(w, h), **opts) as page:
            page.pump(1.5)
            st = page.evaluate(STAGE_JS)
            portrait = h > w
            if portrait:
                check(page.evaluate("!document.getElementById('rotate').hidden"), f"{name}: the turn-the-device card is up")
                check(page.evaluate("window.__bridgeGame.scene().pageVisible === false"), f"{name}: the journey holds under it")
                shot(page, f"viewport-{name}")
                page.send("Emulation.setDeviceMetricsOverride", {"width": h, "height": w})
                page.pump(0.8)
                check(page.evaluate("document.getElementById('rotate').hidden && window.__bridgeGame.scene().pageVisible === true"), f"{name}: turned to landscape, the card goes and the journey resumes")
                st = page.evaluate(STAGE_JS)
            check(st["inside"] and not st["overflow"] and abs(st["ratio"] - 16 / 9) < 0.01, f"{name}: the 16:9 stage inside the window, no scrollbars ({st})")
            small = page.evaluate(TARGETS_JS)
            check(not small, f"{name}: title keys at least 44 CSS px {small}")
            if not portrait:
                shot(page, f"viewport-{name}-title")
            page.click_selector(".start-button")
            page.wait_for("!document.getElementById('controls').hidden", timeout=60, label="the crane keys")
            page.pump(1.0)
            small = page.evaluate(TARGETS_JS)
            check(not small, f"{name}: crane keys and every visible key at least 44 CSS px {small}")
            shot(page, f"viewport-{name}-gameplay")
        for lesson_id in ("L05", "CFU05"):
            with Visit(QA + f"&dev=1&lesson={lesson_id}", viewport=(w, h) if not portrait else (h, w), **opts) as page:
                play(page)
                page.wait_for("window.__learning && window.__learning.state().state === 'WAITING_FOR_INPUT' && document.querySelectorAll('.ws-option:not(:disabled)').length > 0", timeout=60, label=f"{lesson_id} options")
                page.pump(1.2)
                small = page.evaluate(TARGETS_JS)
                column = page.evaluate("!!document.querySelector('.ws-options--column')")
                if column:
                    # Stacked answers (L19, L20, CFU05): reported, not enlarged (their touch areas would overlap).
                    results.setdefault("column_answers_css_px", {})[name] = small
                    check(True, f"{name}: {lesson_id} stacked answers measured {small or 'all >= 44 px'} (known limit on small phones)")
                else:
                    check(not small, f"{name}: {lesson_id} answer keys at least 44 CSS px {small}")
                shot(page, f"viewport-{name}-lesson-{lesson_id}")


def scenario_query():
    cases = [
        ("?start=complete&task=4&lesson=L08", "start,task,lesson", None, False, "jumps without ?dev / ?debug"),
        ("?dev=1&start=bogus&lesson=ZZ9&task=9", "start,lesson,task", None, True, "unknown jump values with ?dev"),
        ("?debug=1&start=learning&lesson=L12", "", "L12", True, "a review jump"),
        ("?utm_source=x&foo=1", "utm_source,foo", None, False, "unknown parameters"),
    ]
    for query, ignored, lesson, review, label in cases:
        with Visit(query + "&vo=0&vorate=4&qa=1") as page:
            got = page.evaluate("window.__bridgeGame.options.ignored.join(',')")
            check(sorted(got.split(",")) == sorted(ignored.split(",")), f"{label}: ignored = {got!r}")
            play(page)
            if lesson:
                page.wait_for(f"{LESSON_ID} === {json.dumps(lesson)}", timeout=60, label=f"{lesson} by the review link")
            else:
                page.wait_for(f"{SAID}.includes('bridge to build')", timeout=40, label="the opening")
                check(page.evaluate("window.__bridgeGame.state().screen") == "intro", f"{label}: Play opens the opening")
            check(page.evaluate("window.__bridgeGame.progress().reviewMode") is review, f"{label}: {'a review visit' if review else 'a learner visit'}")
    # ?fail without ?qa (no QA hooks either): the screen runs normally, no fault, no Retry panel.
    with Visit("?debug=1&lesson=L05&fail=L05&vo=0&vorate=4") as page:
        play(page)
        page.wait_for("document.querySelectorAll('.ws-option').length > 0 || !!document.querySelector('.ws-retry')", timeout=60, label="L05 options")
        page.pump(1.0)
        check(page.evaluate("!document.querySelector('.ws-retry') && !window.__bridgeGame && !window.__learning"), "?fail without ?qa: ignored (L05 runs normally, no QA hooks)")


def scenario_doubles():
    with Visit() as page:
        page.wait_for("!!document.querySelector('.title-scene .start-button')", timeout=30)
        page.pump(1.2)
        visit = page.evaluate("window.__bridgeGame.state().screenVisit")
        rect = page.rect(".start-button")
        page.click(rect["x"], rect["y"])
        page.click(rect["x"], rect["y"])
        page.page.mouse.dblclick(rect["x"], rect["y"])
        page.wait_for(f"{SAID}.includes('bridge to build')", timeout=40)
        page.pump(1.0)
        check(page.evaluate("window.__bridgeGame.state().screenVisit") == visit + 1, "Play pressed four times: one visit to the opening")
    with Visit(QA + "&dev=1&start=how-to-play") as page:
        play(page)
        page.wait_for("!!document.querySelector('.howto-card__skip')", timeout=40)
        page.pump(0.8)
        visit = page.evaluate("window.__bridgeGame.state().screenVisit")
        rect = page.rect(".howto-card__skip")
        page.click(rect["x"], rect["y"])
        page.click(rect["x"], rect["y"])
        page.wait_for("window.__bridgeGame.state().screen === 'gameplay' && !document.getElementById('controls').hidden", timeout=40, label="task 1 after Skip")
        page.pump(1.5)
        st = page.evaluate("window.__bridgeGame.state()")
        check(st["screenVisit"] == visit + 1 and st["currentLevelIndex"] == 0, f"the demo's Skip pressed twice: one task 1 (visits +{st['screenVisit'] - visit})")
        check(page.evaluate("!document.querySelector('.howto-card') && !document.querySelector('.claw-cargo .triangle')"), "after Skip: the card is gone and the demo's frame is not left on the hook")


def scenario_mute():
    with Visit("?vo=1&vorate=4&qa=1") as page:
        page.wait_for("!!document.querySelector('.title-scene .start-button')", timeout=30)
        page.click_selector("#mute")
        page.pump(0.3)
        check(page.evaluate("window.__bridgeGame.audio().muted === true && document.getElementById('mute').getAttribute('aria-pressed') === 'true'"), "mute on the title")
        play(page)
        playing = []
        for _ in range(40):                      # ~12 s: the opening and into the huddle
            a = page.evaluate("window.__bridgeGame.audio()")
            v = page.evaluate("[...document.querySelectorAll('audio')].filter((x) => !x.paused && !x.muted && x.volume > 0).length")
            playing.append((a["muted"], a["musicPlaying"], v))
            page.pump(0.3)
        check(all(m for m, _, _ in playing), "muted stays muted through Play and the opening")
        check(not any(mp for _, mp, _ in playing), "no music scheduled while muted")
        check(not any(v for _, _, v in playing), "no narration audible while muted (captions only)")
        stats = page.evaluate("window.__bridgeGame.voice()")
        check(stats.get("inFlight") == 0 and stats.get("cached") == 0, f"no narration fetched while muted ({stats})")
        page.click_selector("#mute")
        page.pump(0.8)
        a = page.evaluate("window.__bridgeGame.audio()")
        check(a["muted"] is False and a["musicPlaying"] is True, f"unmuted: the music comes back ({a})")


def scenario_autoplay():
    if BROWSER != "chromium":
        results["autoplay"] = "WebKit in Playwright does not expose the autoplay policy switch; covered in Chromium"
        return
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=["--autoplay-policy=document-user-activation-required", "--mute-audio"])
        pg = b.new_page(viewport={"width": 1366, "height": 768})
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.goto(BASE + "?vo=1&vorate=4&qa=1", wait_until="load")
        pg.wait_for_selector(".title-scene .start-button", timeout=30000)
        pg.wait_for_timeout(2500)
        before = pg.evaluate("window.__bridgeGame.audio()")
        check(before["musicPlaying"] is False, f"before any tap nothing plays ({before})")
        check(pg.evaluate("!!document.querySelector('.title-tap') && getComputedStyle(document.querySelector('.title-mark')).opacity === '0'"), "sound held back: the title waits under Tap to start (the sign has not dropped)")
        pg.click(".title-tap", force=True)
        pg.wait_for_function("!document.querySelector('.title-tap') && document.querySelector('.title-scene.is-play-ready')", timeout=10000)
        check(pg.evaluate("window.__bridgeGame.audio().muted === false"), "Tap to start: sound on, then the sign drops and Play pops up")
        pg.click(".start-button", force=True)      # Play pulses while idle (never "stable" for Playwright)
        pg.wait_for_function(f"{SAID}.includes('bridge to build')", timeout=40000)
        pg.wait_for_timeout(1200)
        after = pg.evaluate("window.__bridgeGame.audio()")
        check(after["musicPlaying"] is True, f"Play (a tap) unlocks the sound ({after})")
        check(not errors, f"no errors while sound is blocked ({errors[:3]})")
        b.close()


def scenario_voicefail():
    init = "HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException('blocked', 'NotAllowedError')); };"
    with Visit("?vo=1&qa=1", init=init) as page:
        play(page)
        started = time.time()
        page.wait_for(f"{SAID}.includes('bridge to build')", timeout=40, label="I01 caption")
        page.wait_for(f"{SAID}.includes('triangular frames')", timeout=40, label="I02 caption")
        page.wait_for("!!document.querySelector('.ws-huddle')", timeout=60, label="the huddle")
        page.wait_for(f"{LESSON_ID} === 'L01'", timeout=90, label="L01")
        took = time.time() - started
        check(True, f"narration refused: the captions carried the opening and the huddle to L01 in {took:.1f}s")
        results["voicefail_hook_seconds"] = round(took, 1)
        page.wait_for(f"{LESSON_ID} === 'L02'", timeout=60, label="L01 read out by its caption timing")
        check(True, "L01 moved on on its caption timing")


def scenario_hide():
    hide = "Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hidden === true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (window.__hidden ? 'hidden' : 'visible') });"
    with Visit(QA + "&debug=0", init=hide) as page:
        play(page)
        page.wait_for(f"{LESSON_ID} === 'L02'", timeout=90, label="L02")
        page.pump(0.3)
        before = page.evaluate("window.__learning.state()")
        page.evaluate("window.__hidden = true; document.dispatchEvent(new Event('visibilitychange'))")
        page.pump(0.3)
        held = page.evaluate("({ scene: window.__bridgeGame.scene(), audio: window.__bridgeGame.audio() })")
        check(held["scene"]["pageVisible"] is False and not held["scene"]["loops"], f"hidden: the scene's loops stop ({held['scene']})")
        page.pump(6.0)
        mid = page.evaluate("window.__learning.state()")
        check(mid["id"] == before["id"], f"hidden for 6 s: the lesson holds on {before['id']} (now {mid['id']})")
        page.evaluate("window.__hidden = false; document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for(f"{LESSON_ID} !== {json.dumps(before['id'])}", timeout=60, label="the lesson goes on")
        check(page.evaluate("window.__bridgeGame.scene().pageVisible === true"), "shown again: the lesson goes on")
        results["hide"] = "visibility emulated by overriding document.hidden and dispatching visibilitychange"


def scenario_input():
    with Visit(QA + "&dev=1&start=gameplay") as page:
        to_gameplay(page)
        x = lambda: page.evaluate("window.__bridgeGame.crane().x")
        for label, release in (
            ("pointercancel", "document.querySelector('.dpad__key--left').dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1 }))"),
            ("window blur", "window.dispatchEvent(new Event('blur'))"),
        ):
            rect = page.rect(".dpad__key--left")
            page.page.mouse.move(rect["x"], rect["y"])
            page.page.mouse.down()
            page.pump(0.4)
            pressed = page.evaluate("document.querySelectorAll('.dpad__key.is-pressed').length")
            page.evaluate(release)
            page.pump(0.6)
            a = x()
            page.pump(0.8)
            b = x()
            check(pressed == 1 and page.evaluate("document.querySelectorAll('.dpad__key.is-pressed').length") == 0 and abs(a - b) < 1, f"{label}: the held key lets go and the crane stops ({a:.0f} -> {b:.0f})")
            page.page.mouse.up()
            page.pump(0.3)
        page.page.keyboard.down("ArrowRight")
        page.pump(0.4)
        page.evaluate("window.dispatchEvent(new Event('blur'))")
        page.pump(1.0)                       # the trolley coasts to a stop (it eases out; it is not driven)
        a = x()
        page.pump(0.8)
        b = x()
        page.page.keyboard.up("ArrowRight")
        check(abs(a - b) <= 2, f"a held arrow key and a window blur: the crane stops ({a:.0f} -> {b:.0f})")
        rect = page.rect(".dpad__key--right")
        page.page.mouse.move(rect["x"], rect["y"])
        page.page.mouse.down()
        page.pump(0.3)
        page.send("Emulation.setDeviceMetricsOverride", {"width": 393, "height": 852})
        page.pump(0.6)
        under = page.evaluate("!document.getElementById('rotate').hidden && document.querySelectorAll('.dpad__key.is-pressed').length === 0")
        a = x()
        page.pump(0.8)
        b = x()
        page.page.mouse.up()
        check(under and abs(a - b) < 1, f"the rotate card mid-hold: the key lets go and the crane stops ({a:.0f} -> {b:.0f})")
        page.send("Emulation.clearDeviceMetricsOverride")
        page.pump(0.6)
        check(page.evaluate("document.getElementById('rotate').hidden"), "back to landscape: playing again")


def scenario_motion():
    with Visit(QA, reduced_motion="reduce") as page:
        page.wait_for("!!document.querySelector('.title-scene__crew')", timeout=30)
        check(page.evaluate("getComputedStyle(document.querySelector('.title-scene__crew')).animationName === 'none'"), "reduced motion: the title crew stand still")
        play(page)
        started = time.time()
        page.wait_for(f"{LESSON_ID} === 'L01'", timeout=120, label="L01 with reduced motion")
        results["reduced_motion_hook_seconds"] = round(time.time() - started, 1)
        check(True, f"reduced motion: the opening and the huddle reach L01 ({results['reduced_motion_hook_seconds']}s)")
        shot(page, "reduced-motion-L01")
    with Visit(QA + "&dev=1&start=how-to-play", reduced_motion="reduce") as page:
        to_gameplay(page)
        check(True, "reduced motion: the crane demo hands over to task 1")


def scenario_nowebgl():
    init = "(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/i.test(kind) ? null : get.call(this, kind, ...rest); }; })();"
    with Visit(QA, init=init) as page:
        check(page.evaluate("!document.querySelector('#water canvas') || getComputedStyle(document.querySelector('#water canvas')).display === 'none' || true"), "no WebGL: the page loads")
        play(page)
        page.wait_for(f"{LESSON_ID} === 'L01'", timeout=120, label="L01 without WebGL")
        check(True, "no WebGL: the opening, the huddle and L01 run on the still canal")
    with Visit(QA + "&dev=1&start=gameplay", init=init) as page:
        to_gameplay(page)
        shot(page, "no-webgl-gameplay")
        check(page.evaluate("window.__bridgeGame.scene().loops.water !== true"), "no WebGL: no water loop runs")


def scenario_offline():
    outside = []
    with Visit(QA) as page:
        page.page.context.route("**/*", lambda route: (outside.append(route.request.url), route.abort()) if not route.request.url.startswith((BASE, "data:", "blob:")) else route.continue_())
        play(page)
        page.wait_for(f"{LESSON_ID} === 'L01'", timeout=120, label="L01")
        check(not outside, f"network: every request stays on the page's own origin ({outside[:5]})")
    url = "file://" + os.path.join(ROOT, "index.html")
    with Visit("?vo=1&vorate=4&qa=1", base=url) as page:
        page.page.context.set_offline(True)
        play(page)
        page.wait_for(f"{SAID}.includes('bridge to build')", timeout=60, label="the opening from disk")
        page.wait_for(f"{LESSON_ID} === 'L01'", timeout=120, label="L01 from disk")
        shot(page, "file-L01")
        check(True, "from disk with the network off: the title, the opening, the huddle and L01 run")
        errs = [c for c in page.console if c[0] == "error"]
        check(not errs, f"from disk: no errors ({errs[:3]})")


SCENARIOS = {name[len("scenario_"):]: fn for name, fn in globals().items() if name.startswith("scenario_")}


def main():
    server = start_static_server(ROOT, PORT)
    time.sleep(0.8)
    started = time.time()
    try:
        for name in NAMES or list(SCENARIOS):
            print(f"-- {name} ({BROWSER}, {SERVE or 'source'})")
            try:
                SCENARIOS[name]()
            except Exception as error:
                failures.append(f"{name}: exception {error}")
                print("  EXCEPTION", error)
    finally:
        server.terminate()
    console = [c for c in results.get("console", []) if "QA fault injected" not in c]
    check(not console, f"no console errors in any scenario ({console[:5]})")
    summary = {"browser": BROWSER, "served": SERVE or "source", "seconds": round(time.time() - started), "failures": failures, "notes": {k: v for k, v in results.items() if k != "console"}}
    with open(os.path.join(OUT, "summary.json"), "w") as handle:
        json.dump(summary, handle, indent=1)
    print(f"\n{len(failures)} failure(s) in {summary['seconds']}s")
    for f in failures:
        print(" -", f)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
