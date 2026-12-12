import { readFileSync, readdirSync } from 'node:fs'
import { getPlatformProxy } from 'wrangler'
import { betterAuth } from 'better-auth'
import { testUtils } from 'better-auth/plugins'
import { authOptions } from '../server/auth'

export async function localDatabase() {
  const runtime = await getPlatformProxy<Env>({ persist: false, remoteBindings: false })
  try {
    const { DB } = runtime.env
    if (!DB) throw Error('ローカルのD1がありません。')
    for (const name of readdirSync('migrations')
      .filter((s) => s.endsWith('.sql'))
      .sort()) {
      const sql = readFileSync(`migrations/${name}`, 'utf8')
        .split(';')
        .filter((v) => v.trim())
      await DB.batch(sql.map((statement) => DB.prepare(statement)))
    }
    const env = {
      DB,
      APP_ORIGIN: 'https://karuta.example.org',
      GOOGLE_CLIENT_ID: 'test-client-id',
      GOOGLE_CLIENT_SECRET: 'test-client-secret',
      BETTER_AUTH_SECRET: crypto.randomUUID() + crypto.randomUUID(),
    }
    const auth = betterAuth({ ...authOptions(env), plugins: [testUtils()] })
    const { test, internalAdapter } = await auth.$context
    async function login() {
      const user = await test.saveUser(test.createUser({ email: `${crypto.randomUUID()}@example.org` }))
      const { headers } = await test.login({ userId: user.id })
      headers.set('x-karuta-user', user.id)
      return { user, headers }
    }
    return { env, login, internalAdapter, dispose: () => runtime.dispose() }
  } catch (error) {
    await runtime.dispose()
    throw error
  }
}
