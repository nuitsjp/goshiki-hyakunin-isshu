# フォントのサブセット生成

`src/base.css` で使う2書体は、リポジトリに固定した `@fontsource` の
`japanese-*-normal.woff2` から、アプリの表示文字だけを残して生成します。
`pyproject.toml` の `fonttools[woff]` はバージョンを固定しています。

## 再生成

リポジトリのルートで `npm ci` を実行して元の書体を用意し、次のコマンドを実行します。

```powershell
uv run --project tools/fonts --locked python tools/fonts/subset_fonts.py
uv run --project tools/fonts --locked python -m unittest discover -s tools/fonts/tests -p "test_*.py"
```

生成スクリプトは `src` のTS/TSX・JSON・HTML・JSを読み取り、CSVは
`catalog.ts` が表示する5列目の下の句だけ、`readings.json` は表示に使う
先頭要素だけを文字集合に加えます。表示文言を追加した場合は、同じコマンドで
再生成してください。縦書き用の `vhea`/`vmtx` と `vert`/`vrt2` は維持します。
