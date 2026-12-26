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

生成スクリプトは `src` のTS/TSX・JS/JSX・JSON・HTMLを読み取ります。
TS/TSXとJS/JSXでは行頭の空白を除いて `//` で始まる行と、
1行が `/* … */` だけの行を除外します。URLや動的なラベルを含む行は残します。
CSVは `catalog.ts` が表示する5列目の下の句だけ、`readings.json` は表示に使う
先頭要素だけを文字集合に加えます。表示文言を追加した場合は、同じコマンドで
再生成してください。縦書き用の `vhea`/`vmtx` と `vert`/`vrt2` は維持します。

各書体をホーム用（`-home`）、対戦・練習用（`-play`）、残りの文字の3ファイルに分けます。
`src/fonts/fonts.css` も同時に生成し、ブラウザーが表示文字に合わせて読み込むようにします。
ホームと配札直前の「読み上げを準備しています…」の表示文言を変えるときは `subset_fonts.py` の `HOME_TEXT` を確認してください。
対戦・練習の文字は `Arena.tsx`、`Practice.tsx`、`Track.tsx`、歌のデータと
`play_text` に指定した色名・数字・準備中の文言から集めます。
再生成後は `tests/performance.browser.js` で初回と初手までの転送量を確認します。
小さいフォントがビルド時にCSSに埋め込まれる場合、その分はCSSの転送量に入ります。
