import sys
import tempfile
import unittest
from pathlib import Path

from fontTools.ttLib import TTFont


TOOLS_DIR = Path(__file__).resolve().parents[1]
ROOT = TOOLS_DIR.parents[1]
sys.path.insert(0, str(TOOLS_DIR))

from subset_fonts import FONT_OUTPUTS, FONT_SOURCES, collect_codepoints


class SubsetFontTest(unittest.TestCase):
    def test_two_local_fonts_are_declared_in_base_css(self) -> None:
        css = (ROOT / "src/base.css").read_text(encoding="utf-8")

        self.assertNotIn("@fontsource/", css)
        self.assertEqual(css.count("@font-face"), 2)
        for output in FONT_OUTPUTS.values():
            self.assertIn(f'url("./fonts/{output.name}")', css)

    def test_generated_fonts_contain_every_character_used_by_the_app(self) -> None:
        required = collect_codepoints(ROOT)

        for output in FONT_OUTPUTS.values():
            with self.subTest(output=output.name):
                with TTFont(output) as font:
                    cmap = {
                        codepoint
                        for table in font["cmap"].tables
                        if table.isUnicode()
                        for codepoint in table.cmap
                    }
                self.assertEqual(required - cmap, set())

    def test_generated_fonts_keep_vertical_writing_tables_and_features(self) -> None:
        for output in FONT_OUTPUTS.values():
            with self.subTest(output=output.name):
                with TTFont(output) as font:
                    self.assertIn("vhea", font)
                    self.assertIn("vmtx", font)
                    self.assertIn("GSUB", font)
                    features = {
                        record.FeatureTag
                        for record in font["GSUB"].table.FeatureList.FeatureRecord
                    }
                    self.assertTrue({"vert", "vrt2"} <= features)

    def test_generated_fonts_are_smaller_than_the_original_japanese_fonts(self) -> None:
        for name, output in FONT_OUTPUTS.items():
            with self.subTest(output=output.name):
                self.assertLess(output.stat().st_size, FONT_SOURCES[name].stat().st_size)

    def test_generated_fonts_keep_the_source_font_timestamps(self) -> None:
        for name, output in FONT_OUTPUTS.items():
            with self.subTest(output=output.name):
                with TTFont(FONT_SOURCES[name]) as source, TTFont(output) as generated:
                    self.assertEqual(generated["head"].created, source["head"].created)
                    self.assertEqual(generated["head"].modified, source["head"].modified)

    def test_character_collection_uses_only_displayed_poem_columns(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            data = root / "src/data"
            data.mkdir(parents=True)
            (data / "hyakunin_isshu_with_ruby.csv").write_text(
                "色,作者字,上の句,上の句読み,下の句,未表示,未表示2,未表示3\n"
                "青,甲,乙,丙,下,丁,戊,己\n",
                encoding="utf-8",
            )
            (data / "readings.json").write_text(
                '[["上", "読まない"]]', encoding="utf-8"
            )

            codepoints = collect_codepoints(root)

        self.assertIn(ord("下"), codepoints)
        self.assertIn(ord("上"), codepoints)
        self.assertNotIn(ord("甲"), codepoints)
        self.assertNotIn(ord("読"), codepoints)


if __name__ == "__main__":
    unittest.main()
