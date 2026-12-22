import sys
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from generate_voice import main, measure


class VoiceTest(unittest.TestCase):
    def test_missing_recordings_keep_previous_timings(self):
        with TemporaryDirectory() as folder:
            data = Path(folder)
            (data / "readings.json").write_text('[["a","b"]]')
            timing = data / "timing.json"
            timing.write_text("[]")
            with patch("generate_voice.DATA", data), self.assertRaises(SystemExit):
                main(data)
            self.assertEqual(timing.read_text(), "[]")

    def test_timing(self):
        # 10 msごとの発声と無音。句間の無音を拍の長さから除く。
        samples = np.concatenate([np.r_[np.ones(n), np.zeros(gap)] for n, gap in
                                  [(100, 20), (140, 20), (100, 60), (140, 20), (140, 30)]])
        meta = measure(np.repeat(samples, 240), ["あいうえお かきくけこさし きょうはれた", "たちつてとなに はひふへほまみ"])
        self.assertEqual(len(meta["ends"]), 17)
        self.assertEqual(meta["ends"][4], 1000)
        self.assertEqual(meta["lower"], 4400)
        self.assertEqual(meta["duration"], 7700)


if __name__ == "__main__":
    unittest.main()
