# かるた日和　五色百人一首

五色各20首を使って、コンピューターと対戦したり、下の句を四択で練習したりできるWebアプリです。パソコン・タブレット・スマートフォンで動作します。

## ローカルで遊ぶ

Node.js 24 と npm を使います。音声は収録済みなので、音声合成環境やFirebaseの設定は不要です。

```powershell
npm ci
npm run dev
```

表示されたURLをブラウザーで開きます。音声をオフにしても、上の句が読み上げに合わせて表示されます。

## 対戦

1. 札の色を選んで「対戦をはじめる」を押します。うさぎの「うたちゃん」が対戦相手です。初めての色はおまかせのLv.1で始まります。
2. 60秒の暗記時間に札を押すと、決まり字と上の句を確認できます。「暗記を終える」で短縮できます。
3. 読み上げに合う下の句を、相手より早くタップ・クリックします。キーボードではTabで札に移動し、Enterかスペースを押した瞬間に判定します。長押しによる繰り返し入力は無効です。相手側の10枚も取れます。
4. 17首で集計します。同点なら追加の1首で勝敗を決め、その札は枚数に含めません。
5. 結果画面で初めて取れた歌や自己ベスト、前回との違いを振り返ります。取れなかった札はまとめて練習でき、4枚以上なら優先度の高い3枚だけでも復習できます。

[五色百人一首協会の競技ルール](https://goshoku.org/rule/)を参考にしています。1首につき各自が選べるのは1回です。お手つきの場合は獲得した札から1枚を場に出し、次に取った人が場から最大1枚を獲得します。獲得札がなければ次の1回を休みます。

対戦と練習では、現在の歌と次の歌の音声だけを用意します。音声の読み込み中も札を暗記できます。途中で通信に失敗したら「もう一度読み込む」で同じ歌から続けられます。読み上げが始まるまでコンピューターも札を取りません。

画面上では自動で配札し、序歌とじゃんけんを省略します。同時ならプレイヤーの獲得とします。時間内に両者が取れなかった札は通常戦では除き、同点決定戦では残り3首を順に読んで最初に取れた側の勝ちとします。決定戦では点数を変えません。中断中は時計と音声が止まり、途中でやめた試合は記録されません。

### おまかせと手動設定

- 「おまかせ」は色ごとに、直近5試合までの勝敗、点差、連勝・連敗、上の句での獲得、お手つきと練習の記録を使います。対戦中のレベルは固定です。
- 初戦は点差に応じて1〜5段階を目安に調整します。次の試合からは小幅な調整を基本に、下の句から探す入門段階では急に強くしません。7枚差以上の勝利が続いたときは、直近2試合の実際の取得時刻から同じ札を何枚取れそうか見積もり、最大25段階まで早く追いつきます。
- 前のおまかせ対戦後の練習では、各札の直近2回答を使います。ヒントなしで下の句より早い正解と、ヒントなしの連続正解を各1点、直近の不正解を−1点とし、6点ごとに次のレベルを1段階、最大3段階変えます。聞き直しても回答時間は通算し、ヒントを閉じても使用したことを記録します。
- ＋と−、またはスライダーでLv.1〜100に固定できます。手動の対戦も図鑑と成績に残ります。「おまかせ」に戻すと、手動で選んだ強さの影響を受けずに再開できます。

| レベル | 覚えている札 | 反応時間の目安 |
| --- | ---: | ---: |
| 1 | 0枚 | 4〜6秒 |
| 10 | 2枚 | 3.2〜5秒 |
| 25 | 5枚 | 2.3〜3.8秒 |
| 50 | 10枚 | 1.5〜2.8秒 |
| 75 | 15枚 | 0.85〜1.6秒 |
| 90 | 20枚 | 0.5〜1.1秒 |
| 100 | 20枚 | 0.3〜0.8秒 |

試合ごとに覚えている札を抽選し、その札は決まり字の直後、他の札は下の句の開始から探します。プレイヤー側の札には0.12秒加えます。同じ音で始まる札があるときのお手つき率は20%から0%まで下がります。Lv.100は残り札に応じて決まり字を短くします。音声が終わったあとも相手の予定時刻から1秒後までは判定が続きます。どちらかが取った時点でその首の勝敗は確定します。

### 練習と百首図鑑

練習は「全20枚」「3枚だけ」「苦手な札」から選べます。1問答えるたびに記録するため、中断しても回答済みの分は残ります。練習後はそのまま同じ色で対戦できます。図鑑では札を押してその1枚に絞った四択練習もできます。

対戦中や練習中に別のタブやアプリに移ると、自動的に一時停止します。戻ってから再開するまで、読み上げと計時は進みません。

「成績」の「練習の記録」では、色ごとに最近の最大10問でヒントなしで正解した数と割合が分かります。ヒントを使って正解した問題も、解いた問題数に含めます。20問以上解くと、その前の10問と比較できます。各色の「3枚練習」から、そのまま今日の課題や苦手な札を練習できます。

| 印 | その札で達成したこと |
| --- | --- |
| 星1つ | 練習で正解、または対戦で獲得 |
| 星2つ | ヒントなしで2回続けて練習で正解 |
| 星3つ | 対戦で下の句が始まる前に獲得 |
| 王冠 | 対戦でその札が出たときに、3回続けて決まり字の終了から1.5秒以内に上の句で獲得 |

星2つ以上を「覚えた札」に数えます。星と王冠は一度取ったら残ります。対戦で取り逃した札と練習で間違えた札は「復習」の対象です。対戦で取るか、ヒントなしで正解すると復習の印が消えます。1回休みは取り逃しに含めません。同点決定戦の札は図鑑に反映し、通常17首の点数や平均時間から除きます。

### 今日のミッション

ホームや結果画面の「今日のミッション」を開くと、その色の課題が3つ表示されます。前日までの成績から復習優先の札と上の句で取る目標枚数を選びます。目標は直近3試合までの平均を四捨五入し、上限を12枚とします。まだ上の句で取るのが難しいときは、違う札3枚に練習で正解する課題になります。どの端末でも日本時間の午前0時に更新されます。

違う札3枚の課題を達成するまでは、3枚の練習にその日すでに正解した札を入れません。

## 「あそぶ」の七つの遊び

| 遊び | 進め方 |
| --- | --- |
| 一音でも早く | 3首に挑戦。決まり字が聞こえたら音声を止めて札を選びます。続きから聞くこともできます。同じ札で前回自力で正解したときの音数と比べられます。 |
| うたちゃんの先生 | 先生になって下の句を教えます。一度教えた札はうたちゃんにまかせて取ってもらえます。翌日以降、もう一度教えると復習の印が消えます。 |
| 決まり字！いまだ！ | 3問。押したまま聞き、同じ音から始まる候補の中から正しい札に指を滑らせます。別々に押す操作にも対応。決まり字の前に取ると早すぎと判定し、正解時は決まり字からの秒数を表示します。 |
| 前の自分と対戦 | 同じ色で昨日、1週間前、初めての日、自己ベストから対戦記録を選びます。17首の読み順と以前の自分が札を取った時刻を再現し、札の配置は毎回変えます。以前取れなかった札には手を出しません。17首で同点なら引き分けです。 |
| かぞくで協力かるた | 1台で交代しながら、下の句を教える人と札を探す人に分かれます。17枚集めると、ヒントや取り直しなしで取れた枚数を記録します。ベストは遊んだプロフィールと色ごとに残ります。 |
| 百首の絵巻物 | 図鑑の星に合わせ、絵が線画、色つき、動く風景に変わります。王冠で作者と歌のお話が開きます。絵巻から1首ずつ練習できます。 |
| 日本全国の旅 | 吉野から始まり、歌にゆかりのある12か所を巡ります。その土地の札を先に取ると旅の印が残ります。直前の場所の印を集めるか、その札の星を2つ獲得すると次の場所に進めます。 |

新しい遊びは通常対戦の勝敗や「おまかせ」のレベル調整に含めません。自分で答えた「一音でも早く」「うたちゃんの先生」「決まり字！いまだ！」「日本全国の旅」の回答は練習の記録、図鑑、今日のミッションに反映します。協力と過去の自分との対戦は専用の記録として保存します。

## 家族で成績を引き継ぐ

ログインは任意です。ゲストの対戦・練習はブラウザーのIndexedDB、手動レベルはローカルストレージに残ります。ゲストの起動時には認証APIへの通信もありません。

1. ホーム上部の「おうちの設定」から保護者がGoogleでログインします。
2. ニックネームとアイコンでプロフィールを作ります。1アカウントにつき6人まで、別の端末でも同じプロフィールを選べます。
3. ゲストの成績を移す場合は、移行先の子を選び、もう一度「おうちの設定」を開いて取り込み先と件数を確認します。保存した分だけゲストから消えます。ゲストの手動レベルは移動しません。
4. 共有端末では同期済みの表示を確認し、「保護者の管理」からログアウトします。「ゲストに切り替える」ではログイン状態を維持します。

プロフィール間の切り替えにはパスワードを求めません。家族内の記録は同じ保護者アカウントで閲覧できます。プロフィール削除とアカウント削除には確認語の入力が必要です。アカウント削除時に再認証を求められた場合は、ログイン後にもう一度削除操作を行います。詳しくは[プライバシー案内](public/about.html)を参照してください。

### 保存と同期の仕組み

- Cloudflare Pages Functionsの `/api/*` がBetter Authのセッションを確認します。Googleへ求める権限は `openid email` です。ブラウザーへは家族の識別子とプロフィール一覧を返し、更新時はセッションの所有者と選択中の家族を照合します。
- プロフィールごとの練習は回答ごとに、対戦は終了時に端末に保存します。練習の終了時、ホームに戻ったとき、または回答から15秒経ったときに同期します。対戦の勝敗判定や音声再生は通信を待ちません。
- 最大50件を1組として送信番号を付け、D1に保存するバイナリを16進数で送ります。1回のリクエストで最大16組、16進数の部分は合計92 KiBまでです。APIで全組の形式を検証してからD1に一括保存します。応答を受け取れなかった場合も同じ送信番号と内容で再送し、D1の一意制約で二重登録を防ぎます。
- ゲストからの取り込みは確認画面に集計した範囲に限定します。返ってきた送信番号と内容が一致した分だけ、端末側で同期済みにし、対応するゲストの記録を同じトランザクション内で削除します。別のタブで確認後に増えた記録は残ります。
- 通信の復帰、画面への復帰、次のログイン、「再試行」で未送信分を送ります。ログインの期限が切れた場合は同じ保護者アカウントでログインしてください。
- D1からはプロフィールごとに取得済みの番号より後の履歴を最大64組ずつ受け取ります。同期済みの端末キャッシュにも同じバイナリを保存します。日時の順に並べた履歴から図鑑、ミッション、次のおまかせレベルを再計算します。試合中に別端末で遊んだ分はホームで反映します。
- 手動レベルは色ごとに新しい時刻を優先し、同じ時刻なら先に保存された値を採用します。「おまかせ」に戻した時刻も残します。

## 開発と検証

React、TypeScript、CSS Modules、Vite、Web Audio API を使用しています。

| コマンド | 内容 |
| --- | --- |
| `npm test` | Vitestでゲームの判定、画面、音声、データ、保存処理を検証します。 |
| `npm run all` | 静的解析、テストとカバレッジ、難易度の模擬対戦、型検査、ビルドを順に実行します。 |
| `npm run preview` | ビルド済みの `dist/` をローカルで配信します。 |
| `npm run dev:pages` | ローカルD1にマイグレーションを適用し、ビルド済みの画面とAPIを起動します。 |
| `npm run benchmark:storage` | 模擬成績を4方式でSQLiteに保存し、サイズと全件の復元を確認します。 |

### ローカルでログインを使う

`.dev.vars.example` を `.dev.vars` にコピーし、開発専用の `BETTER_AUTH_SECRET` に32バイト以上の乱数を設定します。本物のGoogleログインには[ウェブアプリケーション用のOAuthクライアント](https://better-auth.com/docs/authentication/google)を用意し、`GOOGLE_CLIENT_ID` と `GOOGLE_CLIENT_SECRET` を設定します。秘密情報はGitに含めません。

`npm run build`、`npm run dev:pages` を実行して `http://localhost:8788` を開きます。リダイレクトURIには `http://localhost:8788/api/auth/callback/google` を登録します。認証設定が欠けている場合もゲストで遊べます。

### Googleに接続しない結合テスト

`npm test` は一時的なローカルD1と、Google側の応答だけを模擬したOAuthの往復を含みます。実際のアカウントは不要です。

ブラウザーで家族機能を確認する場合は、開発用の `BETTER_AUTH_SECRET` を設定してビルド後に、専用のローカルD1で以下を実行します。

```powershell
npx wrangler d1 migrations apply DB --local --persist-to=.playwright-cli/authdb
npx wrangler pages dev dist --ip=127.0.0.1 --port=8788 --persist-to=.playwright-cli/authdb --binding=GOOGLE_CLIENT_ID=test-app --binding=GOOGLE_CLIENT_SECRET=test-only
```

別のターミナルからテスト専用の2家族を作って確認します。ローカルのテスト用CookieはGit対象外の `.playwright-cli/` にのみ出力します。

```powershell
node tests/prepare-family.mjs
playwright-cli -s=family open http://localhost:8788/
playwright-cli -s=family --raw run-code --filename=tests/import.browser.js
playwright-cli -s=family --raw run-code --filename=tests/family.browser.js
playwright-cli -s=family close
```

最初のテストは1,650件の取り込み時間と通信量を測り、別のブラウザー領域で復元した内容と照合します。続くテストは最後にアカウントを削除するため、テスト用ログインの発行から5分以内に実行します。再実行時は `node tests/prepare-family.mjs` で新しい家族を用意します。

ブラウザー検証にはPlaywright CLIを使用します。以下はプレビューがポート4173で起動している場合の例です。成績のないクリーンなセッションで、11種類の画面サイズ、タッチ・キーボード操作、17首の対戦と成績保存を確認します。

```powershell
playwright-cli -s=karuta open http://127.0.0.1:4173/
playwright-cli -s=karuta run-code --filename=tests/layout.browser.js
playwright-cli -s=karuta run-code --filename=tests/input.browser.js
playwright-cli -s=karuta run-code --filename=tests/battle.browser.js
playwright-cli -s=karuta run-code --filename=tests/growth.browser.js
playwright-cli -s=karuta run-code --filename=tests/adventure.browser.js
playwright-cli -s=karuta close
```

[ベンチマーク](BENCHMARK.md) に、模擬対戦の条件と結果、性能の比較と再計測手順をまとめています。画面の文言を変更する場合は、[フォントの生成手順](tools/fonts/README.md) に従って使用文字を更新してください。

ホームの挿絵を変更したときは、`public/uta.webp` から幅530px以下の画面向けに縮小版を作ります。HTMLの先読みとCSSの表示条件を合わせ、どちらか1枚だけを取得します。

```powershell
ffmpeg -v error -i public/uta.webp -vf scale=1008:-2:flags=lanczos -c:v libwebp -quality 80 -compression_level 6 src/uta-small.webp
```

## Cloudflare Pages への公開

[かるた日和](https://goshiki-hyakunin-isshu.pages.dev/) は、Cloudflare Pages のプロジェクト `goshiki-hyakunin-isshu` に `dist/` を直接アップロードして公開しています。保存先はサイトごとに分かれるため、Firebase の試遊版で記録した成績は新しい URL に引き継がれません。

### 初回設定

Node.js 24 と、対象のPagesとD1を編集できるアカウントを使います。`npm ci` の後、`npx wrangler login --scopes account:read user:read pages:write d1:write` で認証します。[Pagesの環境別設定](https://developers.cloudflare.com/pages/functions/wrangler-configuration/)は `wrangler.jsonc` で管理します。プレビューには検証専用の `karuta-records-staging` を使います。

1. 本番DBが未作成の場合だけ `npx wrangler d1 create karuta-records --location=apac --env production --binding DB --update-config=true` を実行します。既存の場合は `env.production.d1_databases` に `binding` が `DB`、`database_name` が `karuta-records`、`database_id` がそのUUIDの設定を追加します。検証用のUUIDは指定できません。
2. Google Cloudで承認済みリダイレクトURIに `https://goshiki-hyakunin-isshu.pages.dev/api/auth/callback/google` を登録します。試遊版の認証は環境を分け、`https://preview.goshiki-hyakunin-isshu.pages.dev/api/auth/callback/google` を使います。
3. 本番用には開発・試遊用と別のシークレットを登録します。値をコマンド引数やファイルに書かず、入力を求められたときに渡します。

```powershell
npx wrangler pages secret put BETTER_AUTH_SECRET --project-name=goshiki-hyakunin-isshu --env production
npx wrangler pages secret put GOOGLE_CLIENT_ID --project-name=goshiki-hyakunin-isshu --env production
npx wrangler pages secret put GOOGLE_CLIENT_SECRET --project-name=goshiki-hyakunin-isshu --env production
npx wrangler types --include-runtime=false --strict-vars=false --env-interface=Env worker-configuration.d.ts
```

バインディングを変更したら生成した型と設定を一緒に管理します。試遊版を使う場合は `--env preview` で別のシークレットを登録し、`npx wrangler d1 migrations apply DB --remote --env preview` を実行します。

### 公開

```powershell
npm run all
if ($LASTEXITCODE -eq 0) { npm run deploy }
```

`npm run deploy` は、本番専用D1とシークレット名を確認し、マイグレーションを適用したうえで、ビルド済みの内容を本番に公開します。試遊用の公開には、ビルド後に `npx wrangler pages deploy dist --project-name=goshiki-hyakunin-isshu --branch=preview` を使います。

画面とAPIは同時に公開します。遊びの種類は回答のフラグの空きビットと試合の種別で区別します。既存の履歴とD1のテーブルを変更する必要はありません。公開前から開いたままの端末では、遊ぶ前にページを再読み込みしてください。

GitHub Actions からの公開には、リポジトリの Actions secrets に `CLOUDFLARE_ACCOUNT_ID` と、対象アカウントのPagesとD1の編集権限を持つ `CLOUDFLARE_API_TOKEN` を登録します。`deploy.yml` は手動実行またはリリースタグのプッシュで、テストに成功した版を公開します。

## データとクレジット

- `src/data/hyakunin_isshu_with_ruby.csv` が色、並び順、取り札の原本です。読み欄に混入したルビと脱字は `src/catalog.ts` で表示時に補正しています。
- `src/data/readings.json` は発音に合わせた仮名です。上の句の字幕と決まり字にも使用します。[全日本かるた協会の読手資料](https://www.karuta.or.jp/static/kitei/20200425-dokushu-text.pdf)を読みの照合に使用しました。
- `src/data/scroll.json` にはCSVと同じ順で歌番号、作者、子ども向けに書いた短いお話、景色の題材を収録しています。`src/Scene.tsx` が題材と札の番号に応じてSVGで描きます。作者と歌番号の照合には[文化ネットの百人一首](https://www.bunkanet.jp/manabi/hyakunin-isshu-karuta/element/)、旅先の選定には[百人一首の地図](https://wich.co.jp/hyakunin/chizu/)を参照しました。
- 「おうちの設定」で読み手を試聴し、この端末の声を選べます。初期設定はFolaです。`public/voice/` の読み手別MP3に `src/data/timing*.json` の字幕と判定時刻が対応します。[音声の生成と検証](tools/voice/README.md)を参照してください。
- アプリのコードは[MITライセンス](LICENSE)です。音声・フォント・アイコンの帰属表示は[クレジット](public/about.html)と[ライセンス一覧](public/licenses.txt)を参照してください。
