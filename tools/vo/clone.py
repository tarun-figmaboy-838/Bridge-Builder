"""Records the lesson's missing lines with free, open-source voice cloning: Chatterbox (Resemble AI, MIT
licence) runs on this Mac, no API key or account, no online service. Each speaker's voice is cloned from
studio clips kept in tools/vo/reference (tool input only, never shipped), so new lines sound like the
recorded ones: the beaver (builder) from his own studio clips, the huddle's crewmates from voices of their own.

One-time setup (a self-contained Python 3.11 in a tool folder, outside the project):
    python3 -m pip install --user uv
    ~/Library/Python/3.9/bin/uv venv --python 3.11 ~/.cache/learning-triangle-voice/venv
    ~/Library/Python/3.9/bin/uv pip install --python ~/.cache/learning-triangle-voice/venv/bin/python chatterbox-tts "setuptools<81" soundfile
    (+ faster-whisper for tools/vo/verify.py; setuptools<81 keeps the pkg_resources Chatterbox's watermarker needs)

Record:
    ~/.cache/learning-triangle-voice/venv/bin/python tools/vo/clone.py           # every lesson line without a clip
    ~/.cache/learning-triangle-voice/venv/bin/python tools/vo/clone.py vo031     # only these ids (re-records them)
    ~/.cache/learning-triangle-voice/venv/bin/python tools/vo/clone.py --say "Line." --voice narrator --out path/voNNN.m4a
                                                                                   # one line to a file (for the game)
    python3 tools/vo/word_times.py && python3 tools/build.py                       # then: captions follow the voice

Clips: assets/audio/vo/voNNN.m4a (AAC 64 kbps mono) and its Ogg Opus twin; js/data/vo-lines.js is updated.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import wave

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from record import ROOT, SCRIPT, VO_DIR, clip_file, lesson_lines, new_clip_file, seconds_of, write_map  # noqa: E402
from media import to_ogg  # noqa: E402  (record.py put tools/ on the path)

REFERENCE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "reference")
# Who sounds like whom: long, clean studio sentences (about 20 s) for the clone to learn from, and a pitch lift.
# builder:  the beaver (yellow hat), the lesson's studio voice (its clips vo021-vo029, kept here after their lines
#           were cut from the lesson).
# narrator: the game's studio narrator (its task lines); also the huddle's left crewmate (blue hat).
# right:    the huddle's right crewmate (red hat): the beaver's voice played 18 % faster, so higher and younger
#           (a plain speed-up: no pitch-shifting artefacts).
VOICES = {
    "builder": {"clips": ["beaver-vo021.m4a", "beaver-vo023.m4a", "beaver-vo027.m4a", "beaver-vo029.m4a"], "lift": 1.0},
    "narrator": {"clips": ["narrator-vo003.mp3", "narrator-vo011.mp3", "narrator-vo014.mp3", "narrator-vo018.mp3"], "lift": 1.0},
    "right": {"clips": ["beaver-vo021.m4a", "beaver-vo023.m4a", "beaver-vo027.m4a", "beaver-vo029.m4a"], "lift": 1.18},
}
VOICES["left"] = VOICES["narrator"]
HUDDLE = r"""
import { LEARNING_COPY } from '%(root)s/js/learning/learning-content.js';
print(JSON.stringify(LEARNING_COPY.huddle));
"""
LEAD_IN_S = 0.3            # the studio clips start speaking about 0.3 s in; new clips match
# The model files, if already fetched into the tool folder; otherwise Chatterbox downloads them itself.
MODEL_DIR = os.path.expanduser("~/.cache/learning-triangle-voice/chatterbox")


def load_model(device):
    from chatterbox.tts import ChatterboxTTS

    if os.path.exists(os.path.join(MODEL_DIR, "t3_cfg.safetensors")):
        return ChatterboxTTS.from_local(MODEL_DIR, device)
    return ChatterboxTTS.from_pretrained(device=device)
TAIL_S = 0.25


# Lines the voice says better with a small change in delivery (the caption keeps the deck's wording):
# a lone "Scalene." before a full stop came out as "scaling"; flowing on with a comma, it is said in full.
SAY_AS = {"Scalene. All sides are different.": "Scalene, all sides are different."}


def speakable(text):
    """The line as it should be said (the screen keeps the deck's wording)."""
    text = SAY_AS.get(text, text)
    text = re.sub(r"(\d+)° angle", r"\1-degree angle", text)        # "one 90° angle" -> "one ninety-degree angle"
    return re.sub(r"\s+", " ", text.replace("°", " degrees")).strip()


def decode_wav(path, out, rate=24000):
    subprocess.run(["afconvert", path, out, "-f", "WAVE", "-d", f"LEI16@{rate}", "-c", "1"], check=True, capture_output=True)


def huddle_lines():
    """The crew huddle's lines with their speakers ({speaker, text}), from learning-content.js."""
    from record import JSC

    with tempfile.NamedTemporaryFile("w", suffix=".mjs", delete=False) as handle:
        handle.write(HUDDLE % {"root": ROOT})
        path = handle.name
    try:
        return json.loads(subprocess.run([JSC, "-m", path], capture_output=True, text=True, check=True).stdout)
    finally:
        os.remove(path)


def build_reference(work, voice="builder"):
    """The voice's reference clips joined with short pauses into one mono WAV."""
    import numpy as np
    import soundfile

    rate, parts = 24000, []
    for name in VOICES[voice]["clips"]:
        tmp = os.path.join(work, name + ".wav")
        decode_wav(os.path.join(REFERENCE_DIR, name), tmp, rate)
        samples, _ = soundfile.read(tmp, dtype="float32")     # afconvert writes WAVE_FORMAT_EXTENSIBLE, which `wave` cannot read
        parts += [samples, np.zeros(int(rate * 0.4), dtype="float32")]
    reference = os.path.join(work, f"reference-{voice}.wav")
    soundfile.write(reference, np.concatenate(parts), rate, subtype="PCM_16")
    return reference


def trim(samples, rate):
    """Silence trimmed to the studio clips' lead-in and a short tail."""
    import numpy as np

    level = np.abs(samples)
    threshold = max(1e-4, level.max() * 0.02)
    voiced = np.nonzero(level > threshold)[0]
    if not len(voiced):
        return samples
    start = max(0, voiced[0] - int(0.02 * rate))
    end = min(len(samples), voiced[-1] + int(TAIL_S * rate))
    return np.concatenate([np.zeros(int(LEAD_IN_S * rate), dtype=samples.dtype), samples[start:end]])


def speak(model, reference, voice, text, clip, work):
    """One line in one voice to clip (.m4a, AAC 64 kbps mono) and its Ogg Opus twin; returns the line as said."""
    import numpy as np

    spoken = speakable(text)
    excited = text.rstrip().endswith("!")
    audio = model.generate(spoken, audio_prompt_path=reference, exaggeration=0.65 if excited else 0.5, cfg_weight=0.5)
    samples = audio.squeeze(0).detach().cpu().numpy().astype(np.float32)
    lift = VOICES[voice]["lift"]
    if lift != 1.0:            # played faster: higher and younger, as a plain speed-up (no pitch-shifting artefacts)
        count = int(len(samples) / lift)
        samples = np.interp(np.linspace(0, len(samples) - 1, count), np.arange(len(samples)), samples).astype(np.float32)
    samples = trim(samples, model.sr)
    wav_path = os.path.join(work, os.path.basename(clip) + ".wav")
    with wave.open(wav_path, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(model.sr)
        handle.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
    subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "64000", wav_path, clip], check=True, capture_output=True)
    to_ogg(clip)
    return spoken


def say_one(args):
    """--say TEXT --voice NAME --out FILE.m4a: one line to a file, for the game (it keeps its own clip map)."""
    import torch

    text, voice, out = args[args.index("--say") + 1], args[args.index("--voice") + 1], args[args.index("--out") + 1]
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    model = load_model(device)
    with tempfile.TemporaryDirectory() as work:
        spoken = speak(model, build_reference(work, voice), voice, text, out, work)
    print(f"recorded {out} ({seconds_of(out)} s, {voice}): {spoken}")


def main():
    import torch

    if "--say" in sys.argv:
        say_one(sys.argv)
        return
    wanted = [arg for arg in sys.argv[1:] if re.fullmatch(r"vo\d+", arg)]
    script = json.load(open(SCRIPT, encoding="utf-8"))
    by_line = {row["line"]: row for row in script}
    next_id = max(int(row["id"][2:]) for row in script) + 1
    rows = []
    lines = [("builder", text, "Triangle workshop") for text in lesson_lines()]
    lines += [(line["speaker"], line["text"], "Crew huddle") for line in huddle_lines()]
    for speaker, text, where in lines:
        row = by_line.get(text)
        if not row:
            row = {"id": f"vo{next_id:03d}", "speaker": speaker, "line": text, "spoken": text, "where": [where], "seconds": 0}
            next_id += 1
            script.append(row)
            by_line[text] = row
        if row not in rows:
            rows.append(row)
    has_clip = lambda row: any(clip_file(row["id"], ext) for ext in ("mp3", "m4a"))
    todo = [row for row in rows if row["id"] in wanted] if wanted else [row for row in rows if not has_clip(row)]
    todo = [row for row in todo if not clip_file(row["id"], "mp3")]   # never replace studio clips
    if not todo:
        print("every lesson line has a clip")
        return
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    print(f"cloning {len(todo)} line(s) on {device}")
    model = load_model(device)
    with tempfile.TemporaryDirectory() as work:
        references = {}
        for row in todo:
            voice = row["speaker"] if row["speaker"] in VOICES else "builder"
            if voice not in references:
                references[voice] = build_reference(work, voice)
            old = clip_file(row["id"], "m4a")
            clip = os.path.join(VO_DIR, new_clip_file(row["id"]))   # a re-recording gets a new name (cached /assets)
            row["spoken"] = speak(model, references[voice], voice, row["line"], clip, work)
            for name in (old, old and old[:-4] + ".ogg"):
                if name and os.path.exists(os.path.join(VO_DIR, name)):
                    os.remove(os.path.join(VO_DIR, name))
            row["seconds"] = seconds_of(clip)
            print(f"recorded {row['id']} ({row['seconds']} s, {voice}): {row['line']}")
            json.dump(script, open(SCRIPT, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    write_map(rows)


if __name__ == "__main__":
    main()
