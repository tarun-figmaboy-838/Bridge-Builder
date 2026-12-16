"""Re-records narration clips in the lesson's own voices, on this Mac: Chatterbox (Resemble AI, MIT licence) clones
the voice from the lesson's studio clips, the way the lesson's other cloned lines were made. No online service, no
API key, no account (ElevenLabs is not used).

It runs the lesson repository's voice tools, read only (nothing there is written):
    LESSON_VO   the lesson's tools/vo folder (default: ~/Downloads/learning triangle/tools/vo)
with the tool Python that folder's clone.py sets up (Chatterbox + faster-whisper):
    ~/.cache/learning-triangle-voice/venv/bin/python tools/vo/retake.py cfu01Success recapLineAcute ...
    ... --takes 4      takes per line (default 3)       --seed 2000   other takes than the last run's
    ... --tighten KEY ...   no new take: cuts long pauses between a clip's sentences (and times its caption again)
    ... --times KEY ...     no new take: only times a clip's caption again
    ... --start-at KEY MS   no new take: the clip starts at MS (the words before it dropped), its caption timed again

For each key (its line is the English text in locales/locales.json):
  1. TAKES takes are recorded, each with its own seed;
  2. Whisper (local) transcribes each take; a pause the voice leaves inside a joined word ("acute ... angled") is
     cut to PAUSE_MS of room tone; the take kept is the one heard word for word as written (no "triangled"), with the
     shortest such pause; for a line that should sound excited, the liveliest of those (the widest pitch range);
  3. assets/VO/en/<key>.m4a (AAC 64 kbps mono) and .ogg (Opus); in js/data/vo-lines.js its seconds and a new
     version `v` (browsers keep clips for a week: the new `v` gives the clip a new URL); in js/data/vo-word-times.js
     when each word starts (the captions follow the voice).
Then: python3 tools/build.py
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True          # never leave cache files in the lesson repository
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LESSON_VO = os.environ.get("LESSON_VO", os.path.expanduser("~/Downloads/learning triangle/tools/vo"))
sys.path.insert(0, LESSON_VO)
import clone                                                     # noqa: E402  voice clone: model, reference voices
from word_times import envelope, voiced_regions, word_times      # noqa: E402  caption timing from the clip itself
from record import seconds_of                                    # noqa: E402

VO_DIR = os.path.join(ROOT, "assets/VO/en")
LINES_JS = os.path.join(ROOT, "js/data/vo-lines.js")
TIMES_JS = os.path.join(ROOT, "js/data/vo-word-times.js")
LOCALES = os.path.join(ROOT, "locales/locales.json")

# Lines not in vo-lines.js yet: who says them.
NEW_SPEAKERS = {"huddleTypes": "builder", "hintMissedSpot": "narrator"}
# How a line is said when its plain text comes out wrong (the caption keeps the text): the recap's name before a
# full stop came out swallowed or misheard ("Optus", "scaling"); flowing on with a comma, it is said in full.
SAY = {
    "recapLineAcute": "Acute angled, all angles are less than 90 degrees.",
    "recapLineRight": "Right angled, one angle is 90 degrees.",
    "recapLineObtuse": "Obtuse angled, one angle is greater than 90 degrees.",
    "recapLineScalene": "Scalene, all sides are different.",
    "cfu01Success": "Great job! You sorted all the triangles!",       # said as a cheer to the end
}
# Delivery: Chatterbox's exaggeration (emotion) and cfg_weight (lower = more relaxed pacing, for lively lines).
STYLE = {
    "cfu01Success": {"exaggeration": 1.3, "cfg_weight": 0.3, "excited": True},
    "huddleTypes": {"exaggeration": 0.75, "cfg_weight": 0.4, "excited": True},
    "hintMissedSpot": {"exaggeration": 0.45, "cfg_weight": 0.6},   # calmer: livelier takes said "bowing" for "glowing"
}
NUMBERS = {"two": "2", "three": "3", "ninety": "90", "summarise": "summarize",
           "scaleen": "scalene"}             # Whisper spells a rare word as it is said: "scaleen" is "scalene" said right
PAUSE_MS = 70           # a pause inside a joined word ("acute ... angled") is cut to this much room tone
FADE_MS = 10
PEAK = 0.89             # loudest sample (-1 dBFS): a louder take is turned down, never cut flat (clipping)
LONG_PAUSE_MS = 800     # --tighten: a pause between a line's sentences longer than this drags...
LEAD_MS = 320           # --start-at: room tone kept before the first word, like the studio clips
SENTENCE_PAUSE_MS = 450 # ...and is cut to this


def words_of(text):
    """Comparable words: lower case, no punctuation, joined words split, ° said as degrees."""
    text = text.lower().replace("°", " degrees").replace("-", " ").replace("’", "'")
    text = re.sub(r"\b(they|we|you)'re\b", r"\1 are", text)          # Whisper writes "they're" either way
    text = re.sub(r"\b(it|that|here|there|what)'s\b", r"\1 is", text)
    return [NUMBERS.get(w, w) for w in re.findall(r"[a-z0-9']+", text)]


def said(text, key):
    """The line as it is said (the caption keeps its own text)."""
    spoken = SAY.get(key) or clone.speakable(text)
    return re.sub(r"(?<=[A-Za-z])-(?=[A-Za-z])", " ", spoken)        # "acute-angled" -> "acute angled": no pause


def edit_distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (x != y))
    return row[-1]


def pitch_range(path):
    """Spread of the voice's pitch (10th to 90th percentile, in semitones): wider sounds livelier."""
    import numpy as np
    import soundfile

    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, "p.wav")
        clone.decode_wav(path, wav, 16000)
        samples, rate = soundfile.read(wav, dtype="float32")
    frame, hop, pitches = 640, 160, []
    loud = np.sqrt(np.mean(samples ** 2)) * 0.8
    for at in range(0, len(samples) - frame, hop):
        chunk = samples[at:at + frame] * np.hanning(frame)
        if np.sqrt(np.mean(chunk ** 2)) < loud:
            continue
        corr = np.correlate(chunk, chunk, "full")[frame - 1:]
        low, high = rate // 400, rate // 70
        lag = low + int(np.argmax(corr[low:high]))
        if corr[lag] > 0.45 * corr[0]:
            pitches.append(rate / lag)
    if len(pitches) < 5:
        return 0.0
    p10, p90 = np.percentile(pitches, [10, 90])
    return round(12 * float(np.log2(p90 / p10)), 1)


def inner_gaps(path, caption, heard):
    """The silences ([start, end] ms) inside the caption's joined words ("acute-angled"), from the clip's loudness;
    None when the take does not say the line word for word."""
    heard = [(part, start, end) for word, start, end in heard for part in words_of(word)]
    if [part for part, _, _ in heard] != words_of(caption):
        return None
    joined, at = [], 0
    for token in caption.replace("°", " degrees").split():
        parts = len(words_of(token))
        if "-" in token and parts > 1:
            joined.append((at, at + parts - 1))
        at += parts
    if not joined:
        return []
    regions = voiced_regions(envelope(path))
    gaps = []
    for first, last in joined:
        lo, hi = heard[first][1] * 1000, heard[last][2] * 1000
        gaps += [(end, start) for (_, end), (start, _) in zip(regions, regions[1:]) if end >= lo and start <= hi]
    return gaps


def close_gaps(wav_path, gaps, clip, keep_ms=PAUSE_MS):
    """Cuts each pause longer than keep_ms down to keep_ms of its own room tone (a short crossfade at the join),
    then writes clip (.m4a) and its .ogg twin again from the cut WAV."""
    import numpy as np
    import soundfile

    samples, rate = soundfile.read(wav_path, dtype="float32")
    fade = int(rate * FADE_MS / 1000)
    for start, end in sorted(gaps, reverse=True):
        a, b = int(rate * start / 1000), int(rate * end / 1000)
        if b - a <= int(rate * keep_ms / 1000):
            continue
        keep = int(rate * keep_ms / 2000)
        cut_from, cut_to = a + keep, b - keep          # keep the pause's first and last PAUSE_MS / 2
        ramp = np.linspace(0, 1, fade, dtype=np.float32)
        joined = samples[cut_from - fade:cut_from] * (1 - ramp) + samples[cut_to - fade:cut_to] * ramp
        samples = np.concatenate([samples[:cut_from - fade], joined, samples[cut_to:]])
    soundfile.write(wav_path, under_peak(samples), rate, subtype="PCM_16")
    subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "64000", wav_path, clip], check=True, capture_output=True)
    clone.to_ogg(clip)


def under_peak(samples):
    """Turned down so its loudest sample is PEAK at most (AAC adds a little on top): never clipped flat."""
    import numpy as np

    peak = float(np.abs(samples).max()) if len(samples) else 0
    return (samples * (PEAK / peak)).astype(np.float32) if peak > PEAK else samples


def onset_ms(path):
    """When the voice is first heard in the clip (ms): its first 10 ms above 3 % of the loudest."""
    import numpy as np
    import soundfile

    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, "o.wav")
        clone.decode_wav(path, wav, 24000)
        samples, rate = soundfile.read(wav, dtype="float32")
    hop = rate // 100
    env = np.array([np.sqrt(np.mean(samples[i:i + hop] ** 2)) for i in range(0, len(samples) - hop, hop)])
    return int(np.nonzero(env > 0.03 * env.max())[0][0] * 10)


def caption_times(caption, clip):
    """When each caption word starts (ms): the lesson's word timing, the first word never after the voice begins
    (a soft "S" can fall under its loudness threshold: "Splash!" showed half a second after it was heard)."""
    times = word_times(caption, voiced_regions(envelope(clip)))
    start = onset_ms(clip)
    if times and times[0] - start > 150:
        times[0] = start
    return times


def transcribe(whisper, path):
    segments, _ = whisper.transcribe(path, word_timestamps=True, beam_size=5, language="en", condition_on_previous_text=False)
    return [(w.word.strip(), w.start, w.end) for s in segments for w in s.words]


def judge(whisper, path, caption):
    heard = transcribe(whisper, path)
    gaps = inner_gaps(path, caption, heard)
    return {
        "heard": " ".join(w for w, _, _ in heard),
        "misses": edit_distance(words_of(caption), words_of(" ".join(w for w, _, _ in heard))),
        "gaps": gaps,
        "gap": None if gaps is None else max([b - a for a, b in gaps], default=0),
        "pitch": pitch_range(path),
        "seconds": seconds_of(path),
    }


def speak(model, reference, voice, text, clip, work, style, seed):
    """One take to clip (.m4a) and its .ogg twin, as clone.speak does, with this line's delivery and seed."""
    import numpy as np
    import torch
    import wave

    torch.manual_seed(seed)
    audio = model.generate(text, audio_prompt_path=reference, exaggeration=style["exaggeration"], cfg_weight=style["cfg_weight"])
    samples = audio.squeeze(0).detach().cpu().numpy().astype(np.float32)
    lift = clone.VOICES[voice]["lift"]
    if lift != 1.0:
        count = int(len(samples) / lift)
        samples = np.interp(np.linspace(0, len(samples) - 1, count), np.arange(len(samples)), samples).astype(np.float32)
    samples = under_peak(clone.trim(samples, model.sr))
    wav_path = os.path.join(work, os.path.basename(clip) + ".wav")
    with wave.open(wav_path, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(model.sr)
        handle.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
    subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "64000", wav_path, clip], check=True, capture_output=True)
    clone.to_ogg(clip)
    return wav_path


def manifest_entry(source, key):
    found = re.search(rf"^  {key}: Object\.freeze\(\{{([^}}]*)\}}\),$", source, re.M)
    if not found:
        return None
    fields = dict(re.findall(r"(\w+): '?([^,']+)'?", found.group(1)))
    return fields


def write_entry(path, key, line):
    """Replaces (or adds, in key order) the `  key: ...,` line of a generated table."""
    source = open(path, encoding="utf-8").read()
    pattern = re.compile(rf"^  {key}: .*,$", re.M)
    if pattern.search(source):
        source = pattern.sub(lambda _: line, source)
    else:
        rows = source.split("\n")
        at = next(i for i, row in enumerate(rows) if re.match(r"^  (\w+): ", row) and re.match(r"^  (\w+): ", row).group(1) > key
                  or row.startswith("});"))
        rows.insert(at, line)
        source = "\n".join(rows)
    open(path, "w", encoding="utf-8").write(source)


def start_at(key, ms, source):
    """Keeps a clip from `ms` on, with LEAD_MS of its own room tone before the voice (a word it opened with dropped:
    "Splash!" is the splash sound now, user 16 Dec), as a new version."""
    import numpy as np
    import soundfile

    entry = manifest_entry(source, key)
    clip = os.path.join(VO_DIR, f"{key}.m4a")
    with tempfile.TemporaryDirectory() as work:
        wav, out = os.path.join(work, f"{key}.wav"), os.path.join(work, f"{key}.m4a")
        clone.decode_wav(clip, wav, 24000)
        samples, rate = soundfile.read(wav, dtype="float32")
        samples = samples[max(0, int(rate * (ms - LEAD_MS) / 1000)):].copy()
        fade = int(rate * FADE_MS / 1000)
        samples[:fade] *= np.linspace(0, 1, fade, dtype=np.float32)
        soundfile.write(wav, under_peak(samples), rate, subtype="PCM_16")
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "64000", wav, out], check=True, capture_output=True)
        clone.to_ogg(out)
        for ext in ("m4a", "ogg"):
            shutil.copyfile(out[:-4] + "." + ext, os.path.join(VO_DIR, f"{key}.{ext}"))
    version = int(entry.get("v", 1)) + 1
    write_entry(LINES_JS, key, f"  {key}: Object.freeze({{ seconds: {seconds_of(clip)}, speaker: '{entry['speaker']}', v: {version} }}),")
    print(f"{key} (v{version}): starts at {ms} ms, now {seconds_of(clip)} s")


def tidy(keys, english, source, tighten):
    """Keeps each clip's recorded voice. --tighten: a pause between its sentences longer than LONG_PAUSE_MS (it drags:
    "That's correct! ... Two sides are equal.") is cut to SENTENCE_PAUSE_MS, and the clip gets a new version;
    --times: only its caption word times are measured again."""
    for key in keys:
        clip = os.path.join(VO_DIR, f"{key}.m4a")
        if tighten:
            entry = manifest_entry(source, key)
            regions = voiced_regions(envelope(clip))
            gaps = [(end, start) for (_, end), (start, _) in zip(regions, regions[1:]) if start - end > LONG_PAUSE_MS]
            if not gaps:
                print(f"{key}: no long pause")
            else:
                with tempfile.TemporaryDirectory() as work:
                    wav, out = os.path.join(work, f"{key}.wav"), os.path.join(work, f"{key}.m4a")
                    clone.decode_wav(clip, wav, 24000)
                    close_gaps(wav, gaps, out, keep_ms=SENTENCE_PAUSE_MS)
                    for ext in ("m4a", "ogg"):
                        shutil.copyfile(out[:-4] + "." + ext, os.path.join(VO_DIR, f"{key}.{ext}"))
                version = int(entry.get("v", 1)) + 1
                write_entry(LINES_JS, key, f"  {key}: Object.freeze({{ seconds: {seconds_of(clip)}, speaker: '{entry['speaker']}', v: {version} }}),")
                source = open(LINES_JS, encoding="utf-8").read()
                print(f"{key} (v{version}): pauses {[b - a for a, b in gaps]} ms cut to {SENTENCE_PAUSE_MS} ms, now {seconds_of(clip)} s")
        times = caption_times(english[key], clip)
        write_entry(TIMES_JS, key, f"  {key}: [{', '.join(str(t) for t in times)}],")
        print(f"{key}: word times {times}")


def main():
    import torch
    from faster_whisper import WhisperModel

    args = sys.argv[1:]
    if "--start-at" in args:
        at = args.index("--start-at")
        key, ms = args[at + 1], int(args[at + 2])
        start_at(key, ms, open(LINES_JS, encoding="utf-8").read())
        tidy([key], json.load(open(LOCALES, encoding="utf-8"))["en"], open(LINES_JS, encoding="utf-8").read(), False)
        return
    if "--tighten" in args or "--times" in args:
        keys = [a for a in args if not a.startswith("--")]
        tidy(keys, json.load(open(LOCALES, encoding="utf-8"))["en"], open(LINES_JS, encoding="utf-8").read(), "--tighten" in args)
        return
    takes = int(args[args.index("--takes") + 1]) if "--takes" in args else 3
    seed = int(args[args.index("--seed") + 1]) if "--seed" in args else 1000
    keys = [a for i, a in enumerate(args) if not a.startswith("--") and (i == 0 or args[i - 1] not in ("--takes", "--seed"))]
    english = json.load(open(LOCALES, encoding="utf-8"))["en"]
    source = open(LINES_JS, encoding="utf-8").read()
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    print(f"voice clone on {device}; {takes} takes per line")
    model = clone.load_model(device)
    whisper = WhisperModel(os.environ.get("WHISPER", "small.en"), device="cpu", compute_type="int8")
    report = []
    with tempfile.TemporaryDirectory() as work:
        references = {}
        for key in keys:
            caption = english[key]
            entry = manifest_entry(source, key) or {}
            speaker = entry.get("speaker") or NEW_SPEAKERS[key]
            voice = speaker if speaker in clone.VOICES else "builder"
            if voice not in references:
                references[voice] = clone.build_reference(work, voice)
            style = {"exaggeration": 0.65 if "!" in caption else 0.5, "cfg_weight": 0.5, "excited": False, **STYLE.get(key, {})}
            old = os.path.join(VO_DIR, f"{key}.m4a")
            before = judge(whisper, old, caption) if os.path.exists(old) else None
            results = []
            for take in range(takes):
                clip = os.path.join(work, f"{key}-{take}.m4a")
                wav = speak(model, references[voice], voice, said(caption, key), clip, work, style, seed=seed + take)
                verdict = judge(whisper, clip, caption)
                cut = ""
                if verdict["gap"] and verdict["gap"] > PAUSE_MS + 30:          # "acute ... angled": close the pause
                    cut = f" (pause {verdict['gap']} ms cut)"
                    close_gaps(wav, verdict["gaps"], clip)
                    verdict = judge(whisper, clip, caption)
                results.append((clip, verdict))
                print(f"  {key} take {take + 1}: misses {verdict['misses']}, gap {verdict['gap']} ms{cut}, "
                      f"pitch {verdict['pitch']} st, {verdict['seconds']} s | {verdict['heard']}", flush=True)
            score = lambda r: (r[1]["misses"], 1 if r[1]["gap"] is None else 0, max(0, (r[1]["gap"] or 0) - 120),
                               -r[1]["pitch"] if style["excited"] else (r[1]["gap"] or 0))
            clip, verdict = min(results, key=score)
            for ext in ("m4a", "ogg"):
                shutil.copyfile(clip[:-4] + "." + ext, os.path.join(VO_DIR, f"{key}.{ext}"))
            version = int(entry.get("v", 1)) + 1
            write_entry(LINES_JS, key, f"  {key}: Object.freeze({{ seconds: {verdict['seconds']}, speaker: '{speaker}', v: {version} }}),")
            times = caption_times(caption, os.path.join(VO_DIR, f"{key}.m4a"))
            write_entry(TIMES_JS, key, f"  {key}: [{', '.join(str(t) for t in times)}],")
            source = open(LINES_JS, encoding="utf-8").read()
            report.append({"key": key, "line": caption, "said": said(caption, key), "before": before, "after": verdict,
                           "takes": [r[1] for r in results], "v": version})
            print(f"kept {key} (v{version}): {verdict['heard']}", flush=True)
    out = os.environ.get("VO_REPORT") or os.path.join(tempfile.gettempdir(), "vo-retake-report.json")
    json.dump(report, open(out, "w"), indent=1)
    print("report:", out)


if __name__ == "__main__":
    main()
