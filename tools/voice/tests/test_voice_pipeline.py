"""合成時の音素とアプリの拍の対応を検証する。"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from generate_voice import count_mora, mora_ends, to_katakana


class VoiceTest(unittest.TestCase):
    def test_phrase(self):
        self.assertEqual(to_katakana("あさぼらけ みるまでに"), "アサボラケ ミルマデニ")
        self.assertEqual(count_mora("あさぼらけ ありあけのつきと みるまでに"), 18)
        self.assertEqual(count_mora("きょう ねん"), 4)

    def test_timestamps(self):
        # 「きょ」「う」「ね」「ん」。音素の時刻は100ナノ秒単位。
        phones = ["sil", "ky", "o", "u", "n", "e", "N", "sil"]
        labels = [f"{i*1000000} {(i+1)*1000000} a^a-{p}+b=c" for i,p in enumerate(phones)]
        self.assertEqual(mora_ends(labels, 80), [220, 320, 520, 620])


if __name__ == "__main__":
    unittest.main()
