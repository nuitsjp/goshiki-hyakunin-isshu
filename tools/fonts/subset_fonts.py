"""アプリで使う文字だけを残したWOFF2フォントを生成する。"""

from __future__ import annotations

import csv
import json
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont


ROOT = Path(__file__).resolve().parents[2]
FONT_SOURCES = {
    "shippori-mincho-700": ROOT
    / "node_modules/@fontsource/shippori-mincho/files/shippori-mincho-japanese-700-normal.woff2",
    "zen-kaku-gothic-new-500": ROOT
    / "node_modules/@fontsource/zen-kaku-gothic-new/files/zen-kaku-gothic-new-japanese-500-normal.woff2",
}
FONT_OUTPUTS = {
    name: ROOT / "src/fonts" / f"{name}.woff2" for name in FONT_SOURCES
}

# 閉じたミッションの本文や任意のプロフィール名は、表示時に残りの文字を取得する。
HOME_TEXT = {
    "shippori-mincho-700": " かるた日和五色百人一首対戦練習",
    "zen-kaku-gothic-new-500": (
        " 0123456789Lv./対戦練習あそぶ図鑑成績設定共有遊び方札の色青ピンク黄緑オレンジ"
        "うたちゃんいっしょに覚えよう！枚たおまかせをはじめる今日のミッションぜんぶ達成読み上げを準備しています…"
    ),
}

# CSSのsystem-ui指定など、アプリ自身のフォントを使わない記号は収集しない。
TEXT_SUFFIXES = frozenset({".html", ".json", ".js", ".jsx", ".ts", ".tsx"})
ASCII_CHARACTERS = "".join(chr(codepoint) for codepoint in range(0x20, 0x7F))


def _text_sources(root: Path) -> list[Path]:
    return [
        path
        for path in sorted((root / "src").rglob("*"))
        if path.is_file() and path.suffix.lower() in TEXT_SUFFIXES
    ]


def _source_text(path: Path) -> str:
    if path.name == "hyakunin_isshu_with_ruby.csv":
        with path.open(encoding="utf-8", newline="") as csv_file:
            rows = csv.reader(csv_file)
            next(rows, None)
            return "".join(row[4] for row in rows if len(row) > 4)
    if path.name == "readings.json":
        readings = json.loads(path.read_text(encoding="utf-8"))
        return "".join(reading[0] for reading in readings)
    text = path.read_text(encoding="utf-8")
    if path.suffix in {".ts", ".tsx", ".js", ".jsx"}:
        # URLを含む表示行を残し、コメントだけの行を除く。
        return "".join(
            line for line in text.splitlines()
            if not line.lstrip().startswith("//")
            and not (line.lstrip().startswith("/*") and line.rstrip().endswith("*/"))
        )
    return text


def collect_codepoints(root: Path = ROOT) -> set[int]:
    """アプリのソースから表示文字を集める。

    コメントだけの行を除き、動的に組み立てるラベルも収集する。
    ASCIIの印字可能文字は、数値・英字・記号として明示的に常備する。
    """

    characters = set(ASCII_CHARACTERS)
    for path in _text_sources(root):
        characters.update(_source_text(path))
    csv_path = root / "src/data/hyakunin_isshu_with_ruby.csv"
    if csv_path.is_file():
        characters.update(_source_text(csv_path))
    characters.difference_update("\r\n\t")
    return {ord(character) for character in characters}


def _unicode_cmap(font: TTFont) -> dict[int, str]:
    cmap: dict[int, str] = {}
    for table in font["cmap"].tables:
        if table.isUnicode():
            cmap.update(table.cmap)
    return cmap


def _format_codepoints(codepoints: set[int]) -> str:
    return ", ".join(f"U+{codepoint:04X}" for codepoint in sorted(codepoints))


def subset_font(name: str, codepoints: set[int], output: Path) -> None:
    source = FONT_SOURCES[name]
    with TTFont(source) as font:
        missing = codepoints - set(_unicode_cmap(font))
        if missing:
            raise ValueError(f"{name}の元フォントに文字がありません: {_format_codepoints(missing)}")

        options = subset.Options()
        options.flavor = "woff2"
        options.layout_features = ["*"]
        options.name_IDs = ["*"]
        subsetter = subset.Subsetter(options=options)
        subsetter.populate(unicodes=sorted(codepoints))
        subsetter.subset(font)
        # 入力の @fontsource フォントに記録された時刻を保持する。
        font.recalcTimestamp = False
        font.flavor = "woff2"
        output.parent.mkdir(parents=True, exist_ok=True)
        font.save(output)


def main() -> None:
    codepoints = collect_codepoints()
    play_text = "青ピンク黄緑オレンジ0123456789読み上げを準備しています…成績を保存しています…"
    for filename in ("Arena.tsx", "Practice.tsx", "Track.tsx", "data/readings.json",
                     "data/hyakunin_isshu_with_ruby.csv"):
        play_text += _source_text(ROOT / "src" / filename)
    css = []
    for name, output in FONT_OUTPUTS.items():
        home = output.with_name(f"{name}-home.woff2")
        initial = set(map(ord, HOME_TEXT[name]))
        play = output.with_name(f"{name}-play.woff2")
        during_play = (set(map(ord, play_text)) & codepoints) - initial
        subset_font(name, initial, home)
        subset_font(name, during_play, play)
        subset_font(name, codepoints - initial - during_play, output)
        family, weight = name.rsplit("-", 1)
        for path, points in ((output, None), (play, during_play), (home, initial)):
            css.extend([
                "@font-face {",
                f'  font-family: "{family.replace("-", " ").title()}";',
                "  font-style: normal;",
                "  font-display: swap;",
                f"  font-weight: {weight};",
                f'  src: url("./{path.name}") format("woff2");',
            ])
            if points:
                css.append(f"  unicode-range: {_format_codepoints(points)};")
            css.append("}")
            print(f"{path} ({path.stat().st_size} bytes)")
    (ROOT / "src/fonts/fonts.css").write_text("\n".join(css) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
