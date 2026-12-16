"""The QA scripts' page interface (tools/qa/cdp.py's CDP class) on Playwright, so the same play-throughs run in
Chromium and in WebKit (Safari's engine).

    page, close = open_page("webkit", viewport=(1366, 768))

Input goes through Playwright's mouse and keyboard (real pointer and key events in the engine, as from a user);
the few DevTools commands the scripts send are translated (mouse events, viewport overrides).
"""
import time

from playwright.sync_api import sync_playwright


# Clicks land only where a player's tap would: the element must be what the page hit-tests at its centre (not
# hidden under another element, not pointer-events: none while it is still coming in, like the title's Play).
HITTABLE = ("(() => { const el = document.querySelector(%s); if (!el) return false; const r = el.getBoundingClientRect();"
            " const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);"
            " return !!hit && (hit === el || el.contains(hit)); })()")


class PlaywrightPage:
    def __init__(self, page, viewport):
        self.page = page
        self.viewport = viewport
        self.console = []
        self.errors = []
        page.on("console", lambda m: self.console.append((m.type, m.text)))
        page.on("pageerror", lambda e: self.errors.append(str(e)))
        page.on("requestfailed", lambda r: self.console.append(("error", f"request failed: {r.url} {r.failure}")) if not r.url.startswith("data:") else None)

    # ---- The calls the scripts make ----
    def evaluate(self, expression, await_promise=True, timeout=60):
        return self.page.evaluate(expression)

    def pump(self, seconds):
        self.page.wait_for_timeout(max(1, int(seconds * 1000)))

    def navigate(self, url, timeout=60):
        self.page.goto(url, wait_until="load", timeout=timeout * 1000)

    def wait_for(self, expression, timeout=30, interval=0.15, label=None):
        deadline = time.time() + timeout
        while time.time() < deadline:
            value = self.evaluate(expression)
            if value:
                return value
            self.pump(interval)
        raise TimeoutError(label or expression)

    def screenshot(self, path):
        self.page.screenshot(path=path)

    def click(self, x, y):
        self.page.mouse.move(x, y)
        self.page.mouse.down()
        self.page.mouse.up()

    def rect(self, selector):
        return self.evaluate(
            "(() => { const el = document.querySelector(%r); if (!el) return null; const r = el.getBoundingClientRect();"
            " return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; })()" % selector)

    def click_selector(self, selector, wait=5.0):
        if ".start-button" in selector:
            # "Tap to start" (only where the browser holds sound back): pressed first, as a player would; then Play.
            self.wait_for("!!document.querySelector('.title-tap') || !document.querySelector('.title-scene.is-gated')", timeout=10, label="the title past its sound check")
            if self.evaluate("!!document.querySelector('.title-tap')", await_promise=False):
                tap = self.rect(".title-tap")
                self.click(tap["x"], tap["y"])
        deadline = time.time() + wait        # up to `wait` s for it to take the click (then it is clicked anyway)
        while time.time() < deadline and not self.evaluate(HITTABLE % repr(selector), await_promise=False):
            self.pump(0.1)
        rect = self.rect(selector)
        if not rect:
            raise RuntimeError(f"no element for {selector}")
        self.click(rect["x"], rect["y"])
        return rect

    def hold_selector(self, selector, seconds):
        rect = self.rect(selector)
        if not rect:
            raise RuntimeError(f"no element for {selector}")
        self.page.mouse.move(rect["x"], rect["y"])
        self.page.mouse.down()
        self.pump(seconds)
        self.page.mouse.up()

    def drag_hold(self, selector, dx, dy, seconds):
        rect = self.rect(selector)
        if not rect:
            raise RuntimeError(f"no element for {selector}")
        x, y = rect["x"], rect["y"]
        self.page.mouse.move(x, y)
        self.page.mouse.down()
        for step in range(1, 6):
            self.page.mouse.move(x + dx * step / 5, y + dy * step / 5)
            self.pump(0.02)
        self.pump(seconds)
        self.page.mouse.up()

    def key(self, key, code, hold=0.0):
        self.page.keyboard.down(key)
        if hold:
            self.pump(hold)
        self.page.keyboard.up(key)

    def send(self, method, params=None, timeout=60):
        """The DevTools commands the scripts use, done with Playwright's own input and viewport calls."""
        params = params or {}
        if method == "Input.dispatchMouseEvent":
            kind = params["type"]
            if kind == "mouseMoved":
                self.page.mouse.move(params["x"], params["y"])
            elif kind == "mousePressed":
                self.page.mouse.move(params["x"], params["y"])
                self.page.mouse.down()
            elif kind == "mouseReleased":
                self.page.mouse.move(params["x"], params["y"])
                self.page.mouse.up()
            return {}
        if method == "Input.dispatchKeyEvent":
            (self.page.keyboard.down if params["type"] == "keyDown" else self.page.keyboard.up)(params["key"])
            return {}
        if method == "Emulation.setDeviceMetricsOverride":
            self.page.set_viewport_size({"width": params["width"], "height": params["height"]})
            return {}
        if method == "Emulation.clearDeviceMetricsOverride":
            self.page.set_viewport_size({"width": self.viewport[0], "height": self.viewport[1]})
            return {}
        raise NotImplementedError(f"{method} is a Chromium DevTools command (run this check with BROWSER=cdp)")


def open_page(browser="chromium", viewport=(1366, 768), *, reduced_motion=None, args=(), touch=False, scale=1, mobile=False):
    """A fresh browser and page. Returns (page, close)."""
    manager = sync_playwright().start()
    engine = getattr(manager, browser)
    launch = {"headless": True}
    if browser == "chromium":
        launch["args"] = ["--autoplay-policy=no-user-gesture-required", "--mute-audio", *args]
    instance = engine.launch(**launch)
    options = {"viewport": {"width": viewport[0], "height": viewport[1]}, "device_scale_factor": scale, "has_touch": touch}
    if mobile and browser == "chromium":
        options["is_mobile"] = True
    if reduced_motion:
        options["reduced_motion"] = reduced_motion
    context = instance.new_context(**options)
    page = PlaywrightPage(context.new_page(), viewport)

    def close():
        try:
            context.close()
            instance.close()
        finally:
            manager.stop()

    return page, close
