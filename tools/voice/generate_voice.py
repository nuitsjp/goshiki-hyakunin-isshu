"""五色百人一首を合成し、同じ合成結果から音声と決まり字の時刻を取り出す。"""

import hashlib
import json
import os
import re
import subprocess
import tarfile
import tempfile
import urllib.request
from pathlib import Path

import numpy as np
import pyopenjtalk

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ("https://files.pythonhosted.org/packages/29/5d/"
          "966296aac74e8fa5c9c586f82df920b9d629da5968f5a86a27b286688f6c/"
          "pyopenjtalk_plus-0.4.1.post10.tar.gz")
SHA256 = "cda6a562a9cb80fbc21d151f0f0264ecd368afa3dfee51dbd7bcfdcb57df5e40"
RATE = 48000
PER_MS = RATE // 1000


def build_engine(work: Path) -> Path:
    # Python版と同じソースのコマンドライン版には音素の開始・終了時刻を出力する -od がある。
    archive = work / "source.tar.gz"
    urllib.request.urlretrieve(SOURCE, archive)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != SHA256:
        raise ValueError("音声合成エンジンのハッシュが一致しません")
    with tarfile.open(archive) as source:
        source.extractall(work, filter="data")
    src = work / "pyopenjtalk_plus-0.4.1.post10/lib/hts_engine_API/src"
    engine = work / "hts_engine.exe"
    subprocess.run([
        "gcc", "-O2", "-DAUDIO_PLAY_NONE", "-I", src / "include",
        *sorted((src / "lib").glob("*.c")), src / "bin/hts_engine.c", "-o", engine,
    ], check=True)
    return engine


def to_katakana(text: str) -> str:
    return "".join(chr(ord(c) + 96) if "ぁ" <= c <= "ゖ" else c for c in text)


def count_mora(text: str) -> int:
    return len(re.sub("[ ゃゅょ]", "", text))


def mora_ends(labels: list[str], offset_ms: float) -> list[int]:
    # 子音と母音で一拍。撥音と促音はそれぞれ単独で一拍になる。
    ends = []
    for line in labels:
        _, end, label = line.split()
        phone = label.split("-", 1)[1].split("+", 1)[0]
        if phone in {"a", "i", "u", "e", "o", "A", "I", "U", "E", "O", "N", "cl"}:
            ends.append(round(int(end) / 10000 - offset_ms))
    return ends


def phrase(text: str, engine: Path, speed: float):
    kana = to_katakana(text)
    nodes = pyopenjtalk.run_frontend(kana, predict_nani=False, use_read_as_pron=True,
                                     revert_long_vowels=True)
    # 句ごとにアクセントを分け、全体が一本調子になるのを防ぐ。
    if "".join(node["pron"] for node in nodes).replace("’", "") != kana.replace(" ", ""):
        raise ValueError(f"意図しない読みの変化: {kana} {nodes}")
    for node in nodes[1:]:
        node["chain_flag"] = 0
    labels = pyopenjtalk.make_label(nodes)
    work = engine.parent
    (work / "input.lab").write_text("\n".join(labels)+"\n", encoding="ascii")
    subprocess.run([
        engine, "-m", os.fsdecode(pyopenjtalk.DEFAULT_HTS_VOICE), "-r", str(speed),
        "-g", "-16", "-od", "times.lab", "-or", "out.raw", "input.lab",
    ], cwd=work, check=True)
    samples = np.fromfile(work / "out.raw", dtype="<i2").astype(float)
    labels = (work / "times.lab").read_text(encoding="ascii").splitlines()
    if int(labels[-1].split()[1]) * RATE != len(samples) * 10_000_000:
        raise ValueError(f"音声と時刻の不一致: {text}")
    # 先頭と末尾の無音を詰める。無声子音や母音の余韻は残す。
    active = np.flatnonzero(np.abs(samples) > np.abs(samples).max() * .005)
    start = max(0, active[0] - 25 * PER_MS)
    stop = min(len(samples), active[-1] + 45 * PER_MS)
    ends = mora_ends(labels, start / PER_MS)
    if len(ends) != count_mora(text):
        raise ValueError(f"拍数の不一致: {text} {ends}")
    return samples[start:stop], ends


def render(upper: str, lower: str, engine: Path, path: Path):
    for speed in (.55, .60, .65):
        first, ends = phrase(upper, engine, speed)
        second, _ = phrase(lower, engine, speed)
        lower_start = len(first) + 380 * PER_MS
        tail = max(240 * PER_MS, 6650 * PER_MS - lower_start - len(second))
        samples = np.concatenate([first, np.zeros(380 * PER_MS), second, np.zeros(tail)])
        if len(samples) <= 7420 * PER_MS:
            break
    if len(samples) > 7420 * PER_MS:
        raise ValueError(f"音声が長すぎます: {upper}")
    normalized = (samples * (28000 / np.abs(samples).max())).astype("<i2")
    subprocess.run([
        "ffmpeg", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(RATE),
        "-ac", "1", "-i", "pipe:0", "-codec:a", "libmp3lame", "-q:a", "3", path,
    ], input=normalized.tobytes(), check=True)
    return {"ends": ends, "lower": round(lower_start / PER_MS), "duration": round(len(samples) / PER_MS)}


def generate():
    data = ROOT / "src/data"
    readings = json.loads((data / "readings.json").read_text(encoding="utf-8"))
    if len(readings) != 100:
        raise ValueError("100首の読みが必要です")
    output = ROOT / "public/voice"
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)
        engine = build_engine(work)
        timings = []
        for i, (upper, lower) in enumerate(readings, 1):
            timing = render(upper, lower, engine, work / f"{i:03}.mp3")
            timings.append(json.dumps(timing))
            print(f"{i:03} {upper} {timing['duration']}ms", flush=True)
        for track in work.glob("*.mp3"):
            (output / track.name).write_bytes(track.read_bytes())
        (data / "timing.json").write_text("[\n  " + ",\n  ".join(timings) + "\n]\n",
                                          encoding="utf-8", newline="\n")


if __name__ == "__main__":
    generate()
