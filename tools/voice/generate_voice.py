"""収録済みのWAVを変換し、読み手と歌ごとに字幕の時刻を推定する。"""
import json
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "src/data"
VOICES = ("Fola", "Kira", "Ludo", "Nanami")


def measure(samples, reading):
    # 10msごとの音量から休止を見つけ、五句の拍数に近い位置の間を選ぶ。
    frames = samples[:len(samples) // 240 * 240].reshape(-1, 240)
    power = np.sqrt(np.mean(frames**2, axis=1))
    active = power > np.max(power) * .035
    first, last = np.flatnonzero(active)[[0, -1]]
    gaps = np.flatnonzero(np.diff(np.r_[True, active, True])).reshape(-1, 2)
    gaps = [(int(a), int(b)) for a, b in gaps if b - a >= 6 and first < a and b < last]
    counts = [len(re.sub("[ゃゅょ]", "", w)) for w in " ".join(reading).split()]
    total = int(last + 1 - first)
    # 句の途中に長い間がない場合、拍数の比で時刻を補間する。
    start = int(first)
    ends = []
    for i in range(3):
        expected = first + total * sum(counts[:i+1]) / sum(counts)
        choices = [(min(b-a, 95) - abs((a+b)/2-expected)*.75, a, b)
                   for a, b in gaps if a > start+25 and abs((a+b)/2-expected) < total*.115]
        _, end, following = max(choices + [(0, round(expected), round(expected)+1)])
        ends.extend(round(10*(start+(end-start)*j/counts[i])) for j in range(1, counts[i]+1))
        start = following
    return dict(ends=ends, lower=start*10, duration=round(len(samples)/24))


def convert(job):
    source, dest, reading = job
    def ffmpeg(*args):
        return subprocess.check_output(["ffmpeg", "-nostdin", "-v", "error", "-y", *args])
    ffmpeg("-i", source, "-af", "silenceremove=start_periods=1:start_duration=0.015:start_threshold=-50dB:start_silence=0.04,loudnorm=I=-20:TP=-2:LRA=7",
           "-ac", "1", "-ar", "24000", "-b:a", "96k", dest)
    audio = np.frombuffer(ffmpeg("-i", dest, "-f", "f32le", "pipe:1"), dtype="<f4")
    return measure(audio, reading)


def main(folder):
    readings = json.loads((DATA / "readings.json").read_text(encoding="utf-8"))
    missing = sum(not (folder / f"{name}{n:03}.wav").is_file()
                  for name in VOICES for n in range(1, len(readings)+1))
    if missing:
        raise SystemExit(f"未収録 {missing} 本。変換を中止しました。")
    for name in VOICES:
        out = ROOT / "public/voice" / name.lower()
        out.mkdir(parents=True, exist_ok=True)
        jobs = [(folder / f"{name}{n:03}.wav", out / f"{n:03}.mp3", reading)
                for n, reading in enumerate(readings, 1)]
        with ThreadPoolExecutor(max_workers=5) as pool:
            timings = list(pool.map(convert, jobs))
        target = DATA / ("timing.json" if name == "Fola" else f"timing-{name.lower()}.json")
        target.write_text("[\n  " + ",\n  ".join(json.dumps(t) for t in timings) + "\n]\n", encoding="utf-8")
        print(name, len(timings), flush=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
