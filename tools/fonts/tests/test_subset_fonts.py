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
    def test_subsets_together_stay_smaller_than_the_two_unsplit_fonts(self) -> None:
        parts = list((ROOT / "src/fonts").glob("*.woff2"))
        self.assertLess(sum(path.stat().st_size for path in parts), 264_088)
        play = sum(path.stat().st_size for path in parts if "-play" in path.stem)
        self.assertLessEqual(play, 72_940)

    def test_comment_only_characters_are_not_shipped_but_links_and_visible_text_are(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            src = root / "src"
            src.mkdir()
            (src / "view.tsx").write_text(
                '  // 説明\n  /* 補足 */\n<a href="https://example.org/">歌</a>\n',
                encoding="utf-8",
            )
            (src / "model.ts").write_text(
                '// 仕様\nconst value = "読";\n', encoding="utf-8"
            )
            points = collect_codepoints(root)
        self.assertTrue(set(map(ord, "歌読")) <= points)
        self.assertFalse(set(map(ord, "説明補足仕様")) & points)

    def test_home_loads_only_the_small_subsets(self) -> None:
        sizes = 0
        for name, output in FONT_OUTPUTS.items():
            home = output.with_name(f"{name}-home.woff2")
            sizes += home.stat().st_size
            with TTFont(home) as font:
                self.assertTrue(set(map(ord, "対戦")) <= set(font.getBestCmap()))
        self.assertLessEqual(sizes, 15_436)

    def test_loading_message_uses_the_home_font_before_dealing(self) -> None:
        path = FONT_OUTPUTS["zen-kaku-gothic-new-500"].with_name("zen-kaku-gothic-new-500-home.woff2")
        with TTFont(path) as font:
            self.assertTrue(set(map(ord, "読み上げを準備しています…")) <= set(font.getBestCmap()))

    def test_play_does_not_require_the_full_fonts(self) -> None:
        for name, output in FONT_OUTPUTS.items():
            play = output.with_name(f"{name}-play.woff2")
            with TTFont(play) as font:
                with TTFont(output.with_name(f"{name}-home.woff2")) as home:
                    chars = set(font.getBestCmap()) | set(home.getBestCmap())
                    self.assertTrue(set(map(ord, "ゆ青ピンク黄緑オレンジ0123456789")) <= chars)
            self.assertLess(play.stat().st_size, 55000)

    def test_local_fonts_are_declared_in_css(self) -> None:
        self.assertIn('import "./fonts/fonts.css"', (ROOT / "src/base.css").read_text(encoding="utf-8"))
        css = (ROOT / "src/fonts/fonts.css").read_text(encoding="utf-8")

        self.assertNotIn("@fontsource/", css)
        self.assertEqual(css.count("@font-face"), 6)
        for output in FONT_OUTPUTS.values():
            self.assertIn(f'url("./{output.name}")', css)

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
                for part in ("home", "play"):
                    with TTFont(output.with_name(f"{output.stem}-{part}.woff2")) as font:
                        points = set(font.getBestCmap())
                    self.assertFalse(points & cmap)
                    cmap.update(points)
                self.assertEqual(required, cmap)

    def test_generated_fonts_keep_vertical_writing_tables_and_features(self) -> None:
        for output in (ROOT / "src/fonts").glob("*.woff2"):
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

    def test_generated_fonts_keep_source_timestamps_copyright_and_license(self) -> None:
        for name, source_path in FONT_SOURCES.items():
            with TTFont(source_path) as source:
                for output in (ROOT / "src/fonts").glob(f"{name}*.woff2"):
                    with self.subTest(output=output.name), TTFont(output) as generated:
                        self.assertEqual(generated["head"].created, source["head"].created)
                        self.assertEqual(generated["head"].modified, source["head"].modified)
                        for name_id in (0, 14):
                            self.assertEqual(
                                generated["name"].getDebugName(name_id),
                                source["name"].getDebugName(name_id),
                            )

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
