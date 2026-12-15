"""Performance measurements (headless Chromium through Playwright; DevTools network and CPU throttling).

    python3 tools/qa/perf.py load   [NAME=DIR ...]                 time to a usable title, bytes per phase
    python3 tools/qa/perf.py hook                                   the opening at real narration speed: duration,
                                                                    bytes, frames (p50 / p95), long tasks
    python3 tools/qa/perf.py frames                                 frames and long tasks: the crane demo and task 1
    python3 tools/qa/perf.py cycles                                 5 x Build it again: heap, DOM nodes, listeners,
                                                                    live blob URLs, the narration cache

Profiles: unthrottled; constrained (1.6 Mbps down, 750 Kbps up, 150 ms RTT, CPU 4x slower); stress (400 Kbps down
and up, 400 ms RTT, CPU 4x slower); low-end (a cheap phone: the constrained network with the CPU 6x slower). Every load is run 3 times cold (a new browser profile: empty cache) and 3 times
warm (the same profile, loaded again); the medians are reported. The server sends the cache headers of vercel.json
(scripts and styles: immutable for a year; pictures and narration: a week; the page and the text: no-cache).
Results: test-results/perf/<mode>.json. Headless Chromium draws in software on this machine's CPU: frame times are
this machine's, not a phone's (docs/PERFORMANCE_REPORT.md says what that means).
"""
import email.utils
import functools
import gzip
import http.server
import json
import os
import socketserver
import statistics
import sys
import threading
import time

from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))

PROJECT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(PROJECT, "test-results", "perf")
os.makedirs(OUT, exist_ok=True)
PROFILES = {
    "unthrottled": None,
    "constrained": {"down": 1.6e6, "up": 750e3, "rtt": 150, "cpu": 4},
    "stress": {"down": 400e3, "up": 400e3, "rtt": 400, "cpu": 4},
    "low-end": {"down": 1.6e6, "up": 750e3, "rtt": 150, "cpu": 6},
}
RUNS = int(os.environ.get("RUNS", 3))
BLOB_JS = """(() => { const c = URL.createObjectURL.bind(URL), r = URL.revokeObjectURL.bind(URL); window.__blobs = new Set();
  URL.createObjectURL = (o) => { const u = c(o); window.__blobs.add(u); return u; };
  URL.revokeObjectURL = (u) => { window.__blobs.delete(u); return r(u); }; })();"""
FRAMES_JS = """(() => { window.__frames = []; window.__long = []; let last = performance.now(); let on = true;
  const tick = (t) => { if (!on) return; window.__frames.push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(e.duration))).observe({ type: 'longtask', buffered: false }); } catch (e) {}
  window.__stopFrames = () => { on = false; }; })()"""


# ---------- A static server like Vercel: vercel.json's cache headers, text compressed ----------

TEXT = (".js", ".css", ".html", ".json")


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        """Scripts, styles, the page and the text go out gzip-compressed (Vercel compresses them; it uses Brotli, a
        little smaller), with Last-Modified and 304 answers like the plain files."""
        path = self.translate_path(self.path)
        if os.path.isdir(path):
            path = os.path.join(path, "index.html")
        if not (path.endswith(TEXT) and os.path.isfile(path) and "gzip" in self.headers.get("Accept-Encoding", "")):
            return super().do_GET()
        mtime = int(os.path.getmtime(path))
        since = self.headers.get("If-Modified-Since")
        if since:
            try:
                if email.utils.parsedate_to_datetime(since).timestamp() >= mtime:
                    self.send_response(304)
                    self.end_headers()
                    return
            except (TypeError, ValueError):
                pass
        with open(path, "rb") as handle:
            data = gzip.compress(handle.read(), 6)
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Last-Modified", self.date_time_string(mtime))
        self.end_headers()
        self.wfile.write(data)

    def end_headers(self):
        path = self.path.split("?")[0]
        if path.startswith(("/js/build/", "/css/build/")):
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        elif path.startswith("/assets/"):
            self.send_header("Cache-Control", "public, max-age=604800, stale-while-revalidate=86400")
        else:
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()


def serve(root, port):
    server = socketserver.ThreadingTCPServer(("127.0.0.1", port), functools.partial(Handler, directory=root))
    server.daemon_threads = True
    server.allow_reuse_address = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


# ---------- Browser ----------

class Session:
    """A browser context with a DevTools session: throttling, byte counting, counters."""

    def __init__(self, playwright, profile, viewport=(1366, 768), user_data=None):
        self.browser = playwright.chromium.launch(headless=True, args=["--autoplay-policy=no-user-gesture-required", "--mute-audio", "--enable-precise-memory-info", "--js-flags=--expose-gc"])
        self.context = self.browser.new_context(viewport={"width": viewport[0], "height": viewport[1]})
        self.context.add_init_script(BLOB_JS)
        self.page = self.context.new_page()
        self.cdp = self.context.new_cdp_session(self.page)
        self.cdp.send("Network.enable")
        self.cdp.send("Performance.enable")
        self.bytes = 0
        self.requests = []
        self.cdp.on("Network.loadingFinished", self._finished)
        self.cdp.on("Network.responseReceived", self._response)
        self._urls = {}
        self.throttle(profile)

    def _response(self, event):
        self._urls[event["requestId"]] = (event["response"]["url"], event["response"].get("fromDiskCache") or event["response"].get("fromServiceWorker"), event["response"]["status"])

    def _finished(self, event):
        self.bytes += event.get("encodedDataLength", 0)
        url, cached, status = self._urls.get(event["requestId"], ("?", False, 0))
        self.requests.append({"url": url, "bytes": event.get("encodedDataLength", 0), "cached": bool(cached), "status": status, "t": time.time()})

    def throttle(self, profile):
        if not profile:
            self.cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 0, "downloadThroughput": -1, "uploadThroughput": -1})
            self.cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
            return
        self.cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": profile["rtt"], "downloadThroughput": profile["down"] / 8, "uploadThroughput": profile["up"] / 8})
        self.cdp.send("Emulation.setCPUThrottlingRate", {"rate": profile["cpu"]})

    def mark(self):
        return self.bytes

    def counters(self):
        self.cdp.send("HeapProfiler.collectGarbage")
        heap = self.cdp.send("Runtime.getHeapUsage")
        dom = self.cdp.send("Memory.getDOMCounters")
        blobs = self.page.evaluate("window.__blobs ? window.__blobs.size : null")
        return {"heapUsedMB": round(heap["usedSize"] / 1e6, 2), "nodes": dom["nodes"], "listeners": dom["jsEventListeners"], "documents": dom["documents"], "liveBlobURLs": blobs}

    def close(self):
        self.context.close()
        self.browser.close()


def usable(page, timeout=300):
    page.wait_for_function("!document.getElementById('loader') || document.getElementById('loader').classList.contains('is-done')", timeout=timeout * 1000)
    page.wait_for_selector(".title-scene .start-button, .start-button", timeout=timeout * 1000)


def median(values):
    values = [v for v in values if v is not None]
    return round(statistics.median(values), 2) if values else None


def frame_stats(page):
    frames = page.evaluate("(window.__stopFrames && window.__stopFrames(), window.__frames || [])")[5:]
    longs = page.evaluate("window.__long || []")
    if not frames:
        return {}
    frames.sort()
    pick = lambda q: round(frames[min(len(frames) - 1, int(q * len(frames)))], 1)
    return {"frames": len(frames), "p50ms": pick(0.5), "p95ms": pick(0.95), "fpsMedian": round(1000 / pick(0.5), 1),
            "over33ms": sum(1 for f in frames if f > 33.4), "longTasks": len(longs), "longTaskMaxMs": round(max(longs), 0) if longs else 0}


# ---------- Modes ----------

def mode_load(targets):
    """Time to a usable title (loader gone, Play there) and the bytes it took; then the bytes once the background
    preloading of every later phase has settled. Cold (new profile) and warm (reloaded)."""
    results = {}
    with sync_playwright() as p:
        for name, root in targets.items():
            port = 8890 + len(results)
            server = serve(root, port)
            url = f"http://127.0.0.1:{port}/?vo=1"
            results[name] = {}
            for profile_name, profile in PROFILES.items():
                runs = {"cold": [], "warm": []}
                for _ in range(RUNS):
                    s = Session(p, profile)
                    for kind in ("cold", "warm"):
                        s.bytes, s.requests = 0, []
                        t0 = time.time()
                        s.page.goto(url, wait_until="commit", timeout=600000)
                        usable(s.page)
                        t_usable = time.time() - t0
                        b_usable = s.bytes
                        # every later phase is fetched in the background: wait until the network is quiet for 2 s
                        quiet_since, last = time.time(), len(s.requests)
                        # (throttled: only the time to a usable title; the later phases are measured unthrottled)
                        deadline = time.time() + (0 if profile else 60)
                        while time.time() < deadline:
                            s.page.wait_for_timeout(500)
                            if len(s.requests) != last:
                                last, quiet_since = len(s.requests), time.time()
                            elif time.time() - quiet_since > 2.0:
                                break
                        runs[kind].append({"usableS": round(t_usable, 2), "usableBytes": b_usable, "settledBytes": s.bytes,
                                           "settledS": round(time.time() - t0 - 2.0, 1), "requests": len(s.requests)})
                    s.close()
                results[name][profile_name] = {kind: {"median": {k: median([r[k] for r in rs]) for k in rs[0]}, "runs": rs} for kind, rs in runs.items()}
                med = results[name][profile_name]
                print(f"{name:12} {profile_name:12} cold usable {med['cold']['median']['usableS']}s {med['cold']['median']['usableBytes'] / 1e6:.2f} MB, settled {med['cold']['median']['settledBytes'] / 1e6:.2f} MB | warm usable {med['warm']['median']['usableS']}s {med['warm']['median']['usableBytes'] / 1e6:.2f} MB", flush=True)
            server.shutdown()
    return results


def mode_hook(_targets):
    """The opening at real narration speed (vo=1, the real clips), Play to L01: duration, bytes, frames."""
    results = {}
    root = PROJECT
    server = serve(root, 8880)
    with sync_playwright() as p:
        for profile_name in ("unthrottled", "constrained"):
            runs = []
            for _ in range(RUNS):
                s = Session(p, PROFILES[profile_name])
                s.page.goto("http://127.0.0.1:8880/?vo=1&qa=1", wait_until="commit", timeout=600000)
                usable(s.page)
                s.page.wait_for_timeout(1500)
                before = s.bytes
                s.page.evaluate(FRAMES_JS)
                s.page.click(".start-button")
                t0 = time.time()
                s.page.wait_for_function("window.__learning && window.__learning.state().id === 'L01'", timeout=240000)
                took = time.time() - t0
                frames = frame_stats(s.page)
                runs.append({"playToL01S": round(took, 1), "bytesDuringHook": s.bytes - before, **frames})
                s.close()
            results[profile_name] = {"median": {k: median([r.get(k) for r in runs]) for k in runs[0]}, "runs": runs}
            print(profile_name, results[profile_name]["median"], flush=True)
    server.shutdown()
    return results


def mode_frames(_targets):
    """Frames during the crane demo (camera, crane, water) and the first task's idle scene."""
    results = {}
    server = serve(PROJECT, 8881)
    with sync_playwright() as p:
        for profile_name in ("unthrottled", "constrained", "low-end"):
            runs = []
            for _ in range(RUNS):
                s = Session(p, PROFILES[profile_name])
                s.page.goto("http://127.0.0.1:8881/?vo=0&qa=1&dev=1&start=how-to-play", wait_until="commit", timeout=600000)
                usable(s.page)
                s.page.wait_for_timeout(2000)
                s.page.click(".start-button")
                s.page.wait_for_selector(".howto-card", timeout=120000)
                s.page.evaluate(FRAMES_JS)
                s.page.wait_for_timeout(8000)
                demo = frame_stats(s.page)
                s.page.wait_for_function("!document.getElementById('controls').hidden", timeout=120000)
                s.page.evaluate(FRAMES_JS)
                s.page.keyboard.down("ArrowLeft")
                s.page.wait_for_timeout(1500)
                s.page.keyboard.up("ArrowLeft")
                s.page.wait_for_timeout(4000)
                play = frame_stats(s.page)
                runs.append({"demo": demo, "task1": play})
                s.close()
            results[profile_name] = {
                part: {k: median([r[part].get(k) for r in runs]) for k in runs[0][part]} for part in ("demo", "task1")
            }
            results[profile_name]["runs"] = runs
            print(profile_name, {k: v for k, v in results[profile_name].items() if k != "runs"}, flush=True)
    server.shutdown()
    return results


def mode_cycles(_targets):
    """5 x (the six tasks, the ending, Build it again), with narration on: do heap, nodes, listeners or blob URLs grow?"""
    import playthrough as P
    from pw_page import PlaywrightPage
    server = serve(PROJECT, 8882)
    rows = []
    with sync_playwright() as p:
        s = Session(p, None)
        page = PlaywrightPage(s.page, (1366, 768))
        P.failures = []
        game = P.Game(page)
        game.shot = lambda name: None
        s.page.goto("http://127.0.0.1:8882/?vo=1&vorate=4&qa=1&dev=1&start=gameplay", wait_until="load")
        usable(s.page)
        s.page.wait_for_timeout(1500)
        s.page.click(".start-button")
        s.page.wait_for_function("!document.getElementById('controls').hidden", timeout=120000)
        rows.append({"cycle": 0, "at": "task 1, first visit", **s.counters(), "voice": page.evaluate("window.__bridgeGame.voice()")})
        for cycle in range(1, 6):
            for index, correct in enumerate(P.CORRECT):
                game.wait(lambda st, i=index: st["instruction"] == P.INSTRUCTIONS[i] and st["crane"] in ("idle", "moving", "alignedWithTriangle") and len(st["options"]) == 3 and not st["platformAway"], 90, f"task {index + 1}")
                game.pick(correct)
                game.carry_to_socket()
                game.drop()
            game.wait(lambda st: st["completion"], 90, "completion")
            s.page.wait_for_selector(".completion__replay", timeout=90000)
            s.page.wait_for_timeout(800)
            s.page.click(".completion__replay")
            s.page.wait_for_function("!document.querySelector('.completion') && !document.getElementById('controls').hidden", timeout=90000)
            s.page.wait_for_timeout(2500)
            rows.append({"cycle": cycle, "at": "task 1 after Build it again", **s.counters(), "voice": page.evaluate("window.__bridgeGame.voice()")})
            print(rows[-1], flush=True)
        s.close()
    server.shutdown()
    return {"rows": rows, "checks_failed": P.failures}


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "load"
    targets = {"integrated": PROJECT}
    for arg in sys.argv[2:]:
        if "=" in arg:
            name, root = arg.split("=", 1)
            targets[name] = root
    result = {"load": mode_load, "hook": mode_hook, "frames": mode_frames, "cycles": mode_cycles}[mode](targets)
    with open(os.path.join(OUT, f"{mode}.json"), "w") as handle:
        json.dump({"mode": mode, "runs": RUNS, "profiles": PROFILES, "result": result, "when": time.strftime("%Y-%m-%d %H:%M")}, handle, indent=1)


if __name__ == "__main__":
    main()
