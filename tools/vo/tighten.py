"""Shortens a pause the voice left inside a word, keeping the recorded voice (no re-recording, no online service).

The studio voice read the hyphen in "acute-angled" as a pause: about half a second in vo095 ("acute ... angled") and
a quarter of a second in vo060. Each listed pause (its start in ms, as tools/vo/word_times.py's loudness envelope
finds it) is cut down to PAUSE_MS of the same room tone, joined with short crossfades; the clip is written again as
AAC 64 kbps with its Ogg twin, and js/data/vo-lines.js gets the new length.

    ~/.cache/learning-triangle-voice/venv/bin/python tools/vo/tighten.py
    python3 tools/vo/word_times.py && python3 tools/build.py          # then: captions follow the new timing

Run once: every run cuts the listed pauses again from the current clips (a pause already short is left alone).
"""
import os
import re
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from record import LINES_JS, VO_DIR, seconds_of  # noqa: E402
from media import to_ogg  # noqa: E402  (record.py put tools/ on the path)

# clip -> starts (ms) of the pauses inside "acute-angled" (between "acute" and "angled", or in "a-cute")
PAUSES = {
    "vo095": [4060],   # "a triangle can be acute ... angled, right-angled or obtuse-angled" (530 ms)
    "vo060": [840],    # "Acute ... angled. All angles are less than 90°." (230 ms)
    "vo044": [1700],   # "Which of these are a ... cute-angled triangles?" (150 ms)
    "vo039": [5220],
    # vo122 "make any angle ... 90 degrees" (460 ms) was cut with `tighten.py vo122:2820` when it was recorded   # "... is called an acute-angled ... triangle." (150 ms)
}
PAUSE_MS = 80
FADE_MS = 10
RATE = 24000


def silent_run(samples, near_ms):
    """The quiet stretch that starts within 40 ms of near_ms, as sample indices [start, end), or None."""
    import numpy as np

    hop = RATE // 100
    frames = len(samples) // hop
    rms = np.sqrt(np.array([np.mean(samples[i * hop:(i + 1) * hop] ** 2) for i in range(frames)]))
    quiet = rms < max(rms.max() * 0.03, 1e-4)
    first = near_ms // 10
    for start in range(max(0, first - 4), min(frames, first + 5)):
        if quiet[start] and (start == 0 or not quiet[start - 1]):
            end = start
            while end < frames and quiet[end]:
                end += 1
            return start * hop, end * hop
    return None


def tighten(clip_id, filename, starts):
    import numpy as np
    import soundfile

    clip = os.path.join(VO_DIR, filename)   # the file vo-lines.js names (a changed clip gets a new name: browsers keep /assets 7 days)
    with tempfile.TemporaryDirectory() as work:
        wav = os.path.join(work, "in.wav")
        subprocess.run(["afconvert", clip, wav, "-f", "WAVE", "-d", f"LEI16@{RATE}", "-c", "1"], check=True, capture_output=True)
        samples, _ = soundfile.read(wav, dtype="float32")
        keep, fade = RATE * PAUSE_MS // 1000, RATE * FADE_MS // 1000
        for near in sorted(starts, reverse=True):
            run = silent_run(samples, near)
            if not run or run[1] - run[0] <= keep:
                print(f"{clip_id}: no pause to cut at {near} ms")
                continue
            a, b = run
            head, tail = samples[:a + keep // 2], samples[b - keep // 2:]
            ramp = np.linspace(0, 1, fade, dtype=np.float32)
            joint = head[-fade:] * (1 - ramp) + tail[:fade] * ramp
            samples = np.concatenate([head[:-fade], joint, tail[fade:]])
            print(f"{clip_id}: pause at {a * 1000 // RATE} ms cut from {(b - a) * 1000 // RATE} to {PAUSE_MS} ms")
        out = os.path.join(work, "out.wav")
        soundfile.write(out, samples, RATE, subtype="PCM_16")
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "64000", out, clip], check=True, capture_output=True)
    to_ogg(clip)
    return seconds_of(clip)


def main():
    """No arguments: the PAUSES above. Or clip:ms pairs, e.g. `tighten.py vo122:2820` (a pause the gap list found)."""
    pauses = PAUSES
    if len(sys.argv) > 1:
        pauses = {}
        for arg in sys.argv[1:]:
            clip_id, at = arg.split(":")
            pauses.setdefault(clip_id, []).append(int(at))
    source = open(LINES_JS, encoding="utf-8").read()
    for clip_id, starts in pauses.items():
        filename = re.search(rf'id: "{clip_id}", file: "([^"]+)"', source).group(1)
        seconds = tighten(clip_id, filename, starts)
        source, count = re.subn(rf'(id: "{clip_id}", file: "[^"]+"(?:, ogg: "[^"]+")?, seconds: )[\d.]+', rf"\g<1>{seconds}", source)
        assert count == 1, clip_id
    open(LINES_JS, "w", encoding="utf-8").write(source)
    print("next: python3 tools/vo/word_times.py && python3 tools/build.py")


if __name__ == "__main__":
    main()
