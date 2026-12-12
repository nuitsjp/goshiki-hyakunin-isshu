import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkDeploy } from './check-deploy.mjs'

const settings = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'))
const prod = { binding: 'DB', database_name: 'karuta-records', database_id: crypto.randomUUID() }
const secrets = ['BETTER_AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']
  .map((key) => `  - ${key}: Value Encrypted`)
  .join('\n')

test('ローカル・試遊用と本番でサイトと保存先を分離する', () => {
  assert.equal(settings.vars.APP_ORIGIN, 'http://localhost:8788')
  assert.equal(settings.env.preview.vars.APP_ORIGIN, 'https://preview.goshiki-hyakunin-isshu.pages.dev')
  assert.equal(settings.env.production.vars.APP_ORIGIN, 'https://goshiki-hyakunin-isshu.pages.dev')
  const preview = settings.env.preview.d1_databases[0]
  assert.equal(preview.database_name, 'karuta-records-staging')
  for (const databases of [
    [],
    [preview],
    [{ ...prod, database_id: preview.database_id }],
    [{ ...prod, database_id: 'local' }],
  ]) {
    const invalid = structuredClone(settings)
    invalid.env.production.d1_databases = databases
    assert.throws(() => checkDeploy(invalid, secrets), /D1/)
  }
})

test('本番の認証用シークレットが不足する場合は公開を止める', () => {
  const config = structuredClone(settings)
  config.env.production.d1_databases = [prod]
  assert.throws(
    () => checkDeploy(config, secrets.replace('GOOGLE_CLIENT_ID', 'OLD_GOOGLE_CLIENT_ID')),
    /GOOGLE_CLIENT_ID/,
  )
  assert.doesNotThrow(() => checkDeploy(config, secrets))
})
