import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

export function checkDeploy(config, names) {
  const db = config.env.production.d1_databases.find((item) => item.binding === 'DB')
  const staging = config.env.preview.d1_databases[0]
  if (
    db?.database_name !== 'karuta-records' ||
    db.database_id === staging.database_id ||
    !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(db.database_id)
  ) {
    throw Error('本番専用のD1が未設定です。READMEの初回設定を確認してください。')
  }
  for (const key of ['BETTER_AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']) {
    if (!names.includes(`- ${key}:`)) throw Error(`Pagesの本番環境に${key}を登録してください。`)
  }
}

if (import.meta.main) {
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'))
  // 固定バージョンのWranglerからシークレット名だけを取得する。
  const names = execFileSync(
    process.execPath,
    [
      'node_modules/wrangler/bin/wrangler.js',
      'pages',
      'secret',
      'list',
      '--project-name',
      config.name,
      '--env',
      'production',
    ],
    { encoding: 'utf8' },
  )
  checkDeploy(config, names)
}
