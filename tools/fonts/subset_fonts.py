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
    return path.read_text(encoding="utf-8")


def collect_codepoints(root: Path = ROOT) -> set[int]:
    """アプリのソースから表示文字を集める。

    TSXの表示文字だけを特別扱いせず、ソース中の文字をすべて集めることで、
    動的に組み立てるラベルや今後追加される表示文言も再生成時に漏らさない。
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


def subset_font(name: str, codepoints: set[int]) -> None:
    source = FONT_SOURCES[name]
    output = FONT_OUTPUTS[name]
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
    for name in FONT_SOURCES:
        subset_font(name, codepoints)
        print(f"{FONT_OUTPUTS[name]} ({FONT_OUTPUTS[name].stat().st_size} bytes)")


if __name__ == "__main__":
    main()
