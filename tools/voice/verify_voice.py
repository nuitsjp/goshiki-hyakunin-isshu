"""すべてのMP3をデコードし、収録時間、先頭の無音、音量を確認する。"""

import json
import subprocess
from pathlib import Path

import numpy as np

root = Path(__file__).resolve().parents[2]
timings = json.loads((root / "src/data/timing.json").read_text(encoding="utf-8"))
assert len(timings) == 100
stats = []
for number, timing in enumerate(timings, 1):
    file = root / f"public/voice/{number:03}.mp3"
    raw = subprocess.check_output([
        "ffmpeg", "-loglevel", "error", "-i", file, "-ac", "1", "-ar", "48000",
        "-f", "f32le", "pipe:1",
    ])
    samples = np.frombuffer(raw, dtype="<f4")
    duration = len(samples) / 48
    peak = np.max(np.abs(samples))
    rms = np.sqrt(np.mean(samples ** 2))
    active = np.flatnonzero(np.abs(samples) >= peak * 0.015)
    leading = active[0] / 48
    trailing = (len(samples) - active[-1]) / 48
    assert abs(duration - timing["duration"]) <= 1, (number, duration)
    assert leading < 100 and trailing < 1500, (number, leading, trailing)
    assert 0.65 < peak < 1 and rms > 0.025, (number, peak, rms)
    stats.append([duration, leading, trailing, peak, rms])

for metric, values in zip(["音声長(ms)", "前無音(ms)", "後無音(ms)", "ピーク", "実効値"], zip(*stats)):
    print(f"{metric} 最小 {min(values):.3f} 平均 {np.mean(values):.3f} 最大 {max(values):.3f}")
print(f"{len(stats)}首を確認しました")
