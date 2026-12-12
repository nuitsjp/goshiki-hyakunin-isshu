# 読み上げ音声の生成と検証

ゲームの実行には生成済みのMP3を使います。以下は読みを修正したときの再生成手順です。

## 環境

Windows上で uv、Python 3.12、gcc（LLVM-MinGW）、FFmpeg を使用します。リポジトリのルートで次を実行してください。

```powershell
uv run --python 3.12 --with pyopenjtalk-plus==0.4.1.post10 python tools/voice/tests/test_voice_pipeline.py
uv run --python 3.12 --with pyopenjtalk-plus==0.4.1.post10 python tools/voice/generate_voice.py
uv run --python 3.12 --with numpy python tools/voice/verify_voice.py
npm test
```

初回の依存取得と、生成時のPyPIソース取得にはネットワーク接続が必要です。外部音声サービスや認証情報は使いません。生成スクリプトは `public/voice/001.mp3` から `100.mp3` までと `src/data/timing.json` を上書きします。

## 時刻の求め方

1. `src/data/readings.json` をCSV順に読み込みます。ひらがなをカタカナに変換し、上の句3句・下の句2句ごとにアクセントを区切ります。
2. pyopenjtalk-plus のソース配布物のSHA-256を確認し、同梱のHTS Engineを一時ディレクトリでビルドします。合成と同時に `-od` で音素の時刻を取得します。
3. 母音、撥音、促音の終端から先頭の無音を切り詰めた時間を引きます。上の句と下の句の間には380ミリ秒を挿入します。
4. 上の句の各拍の終了時刻を `ends`、下の句の開始時刻を `lower`、全体の長さを `duration` にミリ秒で記録します。小書きの「ゃ」「ゅ」「ょ」は前の文字と合わせて一拍です。
5. MP3をデコードし、収録時間、無音の長さ、音量を確認します。Vitestでは札と音声の対応、拍数、時刻の順序を確認します。

## 使用音声

HTS Voice "Mei"（MMDAgent Project Team / Nagoya Institute of Technology、[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)）を使用しています。[原著作権表示](LICENSE-mei-normal.txt)も参照してください。
