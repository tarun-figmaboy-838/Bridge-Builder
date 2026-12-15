"""Writes the measured tables of docs/PERFORMANCE_REPORT.md from test-results/perf/*.json (tools/qa/perf.py;
load-before.json: a load run kept from before a change, for the comparison table).

    python3 tools/qa/perf_report.py > /tmp/tables.md
Prints Markdown; the report quotes it as measured (no number in the report is typed by hand).
"""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
P = os.path.join(ROOT, "test-results", "perf")
load = lambda name: json.load(open(os.path.join(P, f"{name}.json"))) if os.path.exists(os.path.join(P, f"{name}.json")) else None
mb = lambda b: f"{b / 1e6:.2f} MB" if b is not None else "–"

out = []
L = load("load")
if L:
    out.append(f"### Time to a usable title (loader gone, Play on screen); medians of {L['runs']} runs\n")
    out.append("| Build | Profile | Cold: time | Cold: bytes | Warm: time | Warm: bytes |")
    out.append("|---|---|---|---|---|---|")
    for target, profiles in L["result"].items():
        for profile, r in profiles.items():
            c, w = r["cold"]["median"], r["warm"]["median"]
            out.append(f"| {target} | {profile} | {c['usableS']} s | {mb(c['usableBytes'])} | {w['usableS']} s | {mb(w['usableBytes'])} |")
    out.append("\n### Bytes once every later phase has loaded in the background (unthrottled, cold, median)\n")
    out.append("| Build | Title usable | All phases settled | Requests |")
    out.append("|---|---|---|---|")
    for target, profiles in L["result"].items():
        c = profiles["unthrottled"]["cold"]["median"]
        out.append(f"| {target} | {mb(c['usableBytes'])} | {mb(c['settledBytes'])} | {int(c['requests'])} |")
B = load("load-before")
if L and B:
    before = B["result"].get("integrated", {})
    after = L["result"].get("integrated", {})
    out.append(f"\n### Before and after the loading changes (the game, cold, medians of {L['runs']} runs)\n")
    out.append("| Profile | Before: time | Before: bytes | After: time | After: bytes | Change |")
    out.append("|---|---|---|---|---|---|")
    for profile in after:
        if profile not in before:
            continue
        b, a = before[profile]["cold"]["median"], after[profile]["cold"]["median"]
        change = f"{(a['usableS'] - b['usableS']) / b['usableS'] * 100:+.0f}%" if b["usableS"] else "–"
        out.append(f"| {profile} | {b['usableS']} s | {mb(b['usableBytes'])} | {a['usableS']} s | {mb(a['usableBytes'])} | {change} |")
H = load("hook")
if H:
    out.append(f"\n### The opening at real narration speed (Play → L01), production build; medians of {H['runs']} runs\n")
    out.append("| Profile | Play → L01 | Bytes during the hook | Frame p50 | Frame p95 | Frames > 33 ms | Long tasks (max) |")
    out.append("|---|---|---|---|---|---|---|")
    for profile, r in H["result"].items():
        m = r["median"]
        out.append(f"| {profile} | {m['playToL01S']} s | {mb(m['bytesDuringHook'])} | {m.get('p50ms')} ms | {m.get('p95ms')} ms | {m.get('over33ms')} of {m.get('frames')} | {m.get('longTasks')} ({m.get('longTaskMaxMs')} ms) |")
F = load("frames")
if F:
    out.append(f"\n### Frames: the crane demo and task 1 (production build); medians of {F['runs']} runs\n")
    out.append("| Profile | Part | Frame p50 | Frame p95 | ≈ fps (p50) | Frames > 33 ms | Long tasks (max) |")
    out.append("|---|---|---|---|---|---|---|")
    for profile, r in F["result"].items():
        for part in ("demo", "task1"):
            m = r[part]
            out.append(f"| {profile} | {part} | {m.get('p50ms')} ms | {m.get('p95ms')} ms | {m.get('fpsMedian')} | {m.get('over33ms')} of {m.get('frames')} | {m.get('longTasks')} ({m.get('longTaskMaxMs')} ms) |")
C = load("cycles")
if C:
    out.append("\n### 5 × Build it again (six tasks, the ending, replay), narration on; counters at task 1 after each replay\n")
    out.append("| Cycle | JS heap (after GC) | DOM nodes | JS event listeners | Live blob URLs | Narration cache (cached / in flight / queued) |")
    out.append("|---|---|---|---|---|---|")
    for row in C["result"]["rows"]:
        v = row.get("voice") or {}
        out.append(f"| {row['cycle']} | {row['heapUsedMB']} MB | {row['nodes']} | {row['listeners']} | {row['liveBlobURLs']} | {v.get('cached', '–')} / {v.get('inFlight', '–')} / {v.get('queued', '–')} |")
print("\n".join(out))
