"""配信用の全音声とゲーム内のタイミングを照合する。"""
import json
import subprocess
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from generate_voice import ROOT, DATA, VOICES


def check(item):
    path, timing = item
    raw = subprocess.check_output(["ffmpeg", "-loglevel", "error", "-i", path,
                                   "-ac", "1", "-ar", "24000", "-f", "f32le", "pipe:1"])
    audio = np.frombuffer(raw, dtype="<f4")
    peak = np.max(np.abs(audio))
    assert 0 < peak < 1 and np.sqrt(np.mean(audio**2)) > .018, path
    assert abs(len(audio)/24 - timing["duration"]) <= 1, path
    assert timing["ends"][-1] < timing["lower"] < timing["duration"], path


missing = 0
with ThreadPoolExecutor(max_workers=5) as pool:
    for name in VOICES:
        voice = name.lower()
        filename = "timing.json" if voice == "fola" else f"timing-{voice}.json"
        timings = json.loads((DATA / filename).read_text(encoding="utf-8"))
        assert len(timings) == 100
        jobs = [(ROOT / "public/voice" / voice / f"{i:03}.mp3", t)
                for i, t in enumerate(timings, 1) if t is not None]
        list(pool.map(check, jobs))
        print(name, len(jobs), "/ 100")
        missing += 100 - len(jobs)
if missing:
    raise SystemExit(f"Missing: {missing}")
