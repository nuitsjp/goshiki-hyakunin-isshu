# 読み上げ音声

Fola、Kira、Ludo は Gemini 3.8 Flash TTS、Nanami は Azure Speech の ja-JP-NanamiNeural で事前に合成します。ゲームから合成サービスを呼び出すことはありません。

## 音声の追加

1. `src/data/readings.json` の上の句と下の句を順に読み上げ、読み手名と配列の順番（1から100、3桁）を付けて WAV を保存します。例は `Fola001.wav` です。歌番号とは異なります。発音や間を確認し、誤読があれば原稿の漢字や仮名を直して再生成します。
2. 全読み手の WAV が入ったフォルダーを指定して以下を実行します。FFmpeg と uv が必要です。

```powershell
uv run --python 3.12 --with numpy python tools/voice/tests/test_voice_pipeline.py
uv run --python 3.12 --with numpy python tools/voice/generate_voice.py <WAVのフォルダー>
uv run --python 3.12 --with numpy python tools/voice/verify_voice.py
npm test
```

`public/voice/<読み手名の小文字>/` にMP3を作り、10ミリ秒単位の音量と句の拍数から字幕や判定の時刻を推定します。Fola は `src/data/timing.json`、ほかの読み手は `src/data/timing-<読み手名の小文字>.json` に保存します。未収録の歌があれば、ファイルを更新する前に変換を中止します。公開前に全400本の検証を完了してください。
