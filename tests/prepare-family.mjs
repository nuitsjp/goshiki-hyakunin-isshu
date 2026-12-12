// 本番の認証経路にテスト用ログインを作らず、ローカルD1だけに架空の家族を作成する。
import { mkdirSync, writeFileSync } from 'node:fs'
import { getPlatformProxy } from 'wrangler'
import { betterAuth } from 'better-auth'
import { testUtils } from 'better-auth/plugins'
import { authOptions } from '../server/auth.ts'

const path = '.playwright-cli/authdb'
mkdirSync(path, { recursive: true })
const runtime = await getPlatformProxy({ persist: { path: `${path}/v3` }, remoteBindings: false })
try {
  const env = { ...runtime.env, GOOGLE_CLIENT_ID: 'test-app', GOOGLE_CLIENT_SECRET: 'test-only' }
  if (env.APP_ORIGIN !== 'http://localhost:8788' || !env.BETTER_AUTH_SECRET || !env.DB)
    throw Error('開発環境の設定が必要です。')
  const auth = betterAuth({ ...authOptions(env), plugins: [testUtils()] })
  const { test } = await auth.$context
  for (const devices of [['one', 'two'], ['other']]) {
    const user = await test.saveUser(test.createUser({ email: `${crypto.randomUUID()}@example.invalid` }))
    for (const device of devices) {
      const cookies = await test.getCookies({ userId: user.id, domain: 'localhost' })
      writeFileSync(`.playwright-cli/karuta-test-${device}.json`, JSON.stringify({ cookies, origins: [] }), {
        mode: 0o600,
      })
    }
  }
} finally {
  await runtime.dispose()
}
