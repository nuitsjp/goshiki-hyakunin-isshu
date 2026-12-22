// @vitest-environment node
import { afterAll, beforeAll, expect, it } from 'vitest'
import { localDatabase } from './localD1'
import { handle } from '../server/api'
import { pack, unpack } from '../src/packed'
import type { SyncReply } from '../src/syncTypes'

let ctx: Awaited<ReturnType<typeof localDatabase>>
beforeAll(async () => {
  ctx = await localDatabase()
})
afterAll(async () => ctx?.dispose())

function call(path: string, headers?: Headers, method = 'GET', body?: unknown) {
  const { env } = ctx
  const h = new Headers(headers)
  h.set('origin', env.APP_ORIGIN)
  h.set('content-type', 'application/json')
  return handle(
    new Request(`${env.APP_ORIGIN}/api/${path}`, {
      method,
      headers: h,
      body: JSON.stringify(body),
    }),
    env,
  )
}

it('ゲストは家族の情報を取得できず、APIの応答をキャッシュしない', async () => {
  const res = await call('family')
  expect(res.headers.get('cache-control')).toContain('no-store')
  expect(await res.json()).toBeNull()
  expect((await call('players', undefined, 'POST', {})).status).toBe(401)
  expect((await call('auth/get-session')).status).toBe(404)
})

it('D1や認証設定が欠けている環境ではログインを開始しない', async () => {
  const { env } = ctx
  for (const patch of [
    { DB: undefined },
    { BETTER_AUTH_SECRET: '' },
    { GOOGLE_CLIENT_ID: '' },
    { GOOGLE_CLIENT_SECRET: '' },
  ]) {
    const request = new Request(`${env.APP_ORIGIN}/api/auth/sign-in/social`, {
      method: 'POST',
      headers: { origin: env.APP_ORIGIN, 'content-type': 'application/json' },
      body: '{}',
    })
    const response = await handle(request, { ...env, ...patch } as Env)
    expect(response.status).toBe(503)
    expect(response.headers.get('set-cookie')).toBeNull()
  }
})

it('Googleログインを本サイトに限定し、状態をCookieに保存する', async () => {
  const res = await call('auth/sign-in/social', undefined, 'POST', {})
  const url = new URL((await res.json<{ url: string }>()).url)
  expect(url.origin).toBe('https://accounts.google.com')
  expect(url.searchParams.get('client_id')).toBe(ctx.env.GOOGLE_CLIENT_ID)
  expect(url.searchParams.get('redirect_uri')).toBe(`${ctx.env.APP_ORIGIN}/api/auth/callback/google`)
  expect(res.headers.get('set-cookie')).toMatch(/HttpOnly/i)
  expect(res.headers.get('set-cookie')).toMatch(/Secure/i)
})

it('許可していない送信元とJSON以外の書き込みを拒否する', async () => {
  const { headers } = await ctx.login()
  const { env } = ctx
  for (const origin of ['https://unrelated.example', env.APP_ORIGIN]) {
    headers.set('origin', origin)
    headers.set('content-type', origin === env.APP_ORIGIN ? 'text/plain' : 'application/json')
    const res = await handle(
      new Request(`${env.APP_ORIGIN}/api/players`, {
        headers,
        method: 'POST',
        body: '{}',
      }),
      env,
    )
    expect(res.status).toBe(origin === env.APP_ORIGIN ? 415 : 403)
  }
})

it('プロフィールは家族ごとに分け、本名とメールアドレスを端末に返さない', async () => {
  const a = await ctx.login()
  const b = await ctx.login()
  const res = await call('players', a.headers, 'POST', { name: ' はな ', avatar: 2 })
  expect(res.status).toBe(201)
  const player = await res.json<{ id: number }>()
  expect(player).toEqual({ name: 'はな', avatar: 2, id: expect.any(Number) })
  expect(await (await call('family', a.headers)).json()).toEqual({ id: a.user.id, players: [player] })
  expect(await (await call('family', b.headers)).json()).toEqual({ id: b.user.id, players: [] })
  expect((await call(`players/${player.id}`, b.headers, 'DELETE')).status).toBe(404)
  expect((await call(`players/${player.id}`, a.headers, 'DELETE')).status).toBe(204)
  expect((await call(`players/${player.id}`, a.headers, 'DELETE')).status).toBe(404)
})

it('不正なプロフィール名やアイコンを拒否し、一家族6人まで作れる', async () => {
  const { headers } = await ctx.login()
  for (const entry of [
    null,
    {},
    { name: ' ', avatar: 0 },
    { name: 'あ'.repeat(13), avatar: 0 },
    { name: 'あ', avatar: 6 },
    { name: 'あ', avatar: 1.5 },
  ]) {
    expect((await call('players', headers, 'POST', entry)).status).toBe(400)
  }
  for (let i = 0; i < 6; i++) {
    expect((await call('players', headers, 'POST', { name: `はな${i}`, avatar: i })).status).toBe(201)
  }
  expect((await call('players', headers, 'POST', { name: 'そら', avatar: 1 })).status).toBe(409)
})

it('ログアウトでサーバーのセッションも無効にする', async () => {
  const { headers } = await ctx.login()
  expect((await call('auth/sign-out', headers, 'POST', {})).status).toBe(200)
  expect(await (await call('family', headers)).json()).toBeNull()
})

it('認証後にGoogleのトークンをD1のアカウントに残さない', async () => {
  const { user } = await ctx.login()
  await ctx.internalAdapter.createAccount({
    userId: user.id,
    providerId: 'google',
    accountId: crypto.randomUUID(),
    accessToken: 'test',
    refreshToken: 'test',
    idToken: 'test',
  })
  const row = await ctx.env.DB.prepare('SELECT accessToken,refreshToken,idToken FROM account WHERE userId=?')
    .bind(user.id)
    .first()
  expect(row).toEqual({ accessToken: null, refreshToken: null, idToken: null })
})

it('別タブでログインが切り替わった後に別人のアカウントを消さない', async () => {
  const { headers } = await ctx.login()
  headers.set('x-karuta-user', 'different')
  expect((await call('auth/delete-user', headers, 'POST', {})).status).toBe(403)
  expect((await call('auth/sign-out', headers, 'POST', {})).status).toBe(403)
  expect((await call('players', headers, 'POST', { name: 'そら', avatar: 2 })).status).toBe(403)
  expect(await (await call('family', headers)).json()).not.toBeNull()
})

it('アカウント削除でプロフィール・ログイン状態を削除する', async () => {
  const { headers, user } = await ctx.login()
  headers.set('x-karuta-user', user.id)
  await call('players', headers, 'POST', { name: 'そら', avatar: 0 })
  expect((await call('auth/delete-user', headers, 'POST', {})).status).toBe(200)
  expect(await (await call('family', headers)).json()).toBeNull()
  expect(
    await ctx.env.DB.prepare('SELECT count(*) AS n FROM players WHERE owner=?').bind(user.id).first('n'),
  ).toBe(0)
})

const entry = { at: 1700000000123, color: '青', id: 4, correct: true, hint: false, ms: 1234 }
const block = { key: 'a'.repeat(32), data: Buffer.from(pack([entry, entry])).toString('hex') }
const level = { color: '青', level: 52, at: 123 }
const first = { after: 0, blocks: [block], levels: [level] }
async function playerFor(headers: Headers) {
  const player = await (await call('players', headers, 'POST', { name: 'ゆき', avatar: 2 })).json<{
    id: number
  }>()
  return `players/${player.id}`
}

it('履歴はバイナリで追記し、同じ送信のやり直しで件数を増やさない', async () => {
  const { headers } = await ctx.login()
  const path = `${await playerFor(headers)}/sync`
  const send = (body: unknown) => call(path, headers, 'POST', body).then((r) => r.json<SyncReply>())
  const one = await send(first)
  const again = await send(first)
  expect(again).toEqual(one)
  expect(one.levels).toEqual([level])
  expect(one.blocks).toHaveLength(1)
  expect(one.blocks[0].key).toBe(block.key)
  expect(unpack(Buffer.from(one.blocks[0].data, 'hex'))).toEqual([entry, entry])
  const after = one.blocks[0].seq
  const newer = { ...level, at: 125, level: null }
  const two = await send({ after, blocks: [{ ...block, key: 'b'.repeat(32) }], levels: [newer] })
  expect(two.blocks).toHaveLength(1)
  expect(two.blocks[0].seq).toBeGreaterThan(after)
  expect(two.levels).toEqual([newer])
  const simultaneous = { ...newer, level: 91 }
  expect((await send({ after: two.blocks[0].seq, levels: [simultaneous] })).levels).toEqual([newer])
  expect(await send({ after: two.blocks[0].seq, levels: [level] })).toEqual({
    blocks: [],
    levels: [newer],
    more: false,
  })
})

it('別端末の履歴が64組を超えても、同時に送った記録を次のページで一度だけ取得できる', async () => {
  const { headers } = await ctx.login()
  const player = await playerFor(headers)
  const id = Number(player.split('/')[1])
  const db = ctx.env.DB
  await db
    .prepare(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<65)
    INSERT INTO history(player,nonce,data) SELECT ?, randomblob(16),? FROM n`)
    .bind(id, pack([entry]))
    .run()
  const send = (after: number) =>
    call(`${player}/sync`, headers, 'POST', { after, blocks: [block] }).then((r) => r.json<SyncReply>())
  const a = await send(0)
  expect(a.more).toBe(true)
  expect(a.blocks).toHaveLength(64)
  const b = await send(a.blocks[63].seq)
  expect(b.more).toBe(false)
  expect(b.blocks.map((row) => row.key)).toEqual([expect.any(String), block.key])
  expect((await send(b.blocks[1].seq)).blocks).toEqual([])
})

it('別の家族からの同期を拒否し、プロフィール削除時に履歴も消す', async () => {
  const { headers } = await ctx.login()
  const other = await ctx.login()
  const player = await playerFor(headers)
  const path = `${player}/sync`
  expect((await call(path, other.headers, 'POST', first)).status).toBe(404)
  expect(await (await call(path, headers, 'POST', { after: 0 })).json()).toEqual({
    blocks: [],
    levels: [],
    more: false,
  })
  expect((await call(path, headers, 'POST', first)).status).toBe(200)
  expect((await call(path, other.headers, 'POST', { after: 0 })).status).toBe(404)
  expect((await call(player, headers, 'DELETE')).status).toBe(204)
  expect((await call(path, headers, 'POST', first)).status).toBe(404)
  for (const table of ['history', 'levels']) {
    expect(
      await ctx.env.DB.prepare(`SELECT count(*) n FROM ${table} WHERE player=?`)
        .bind(Number(player.split('/')[1]))
        .first('n'),
    ).toBe(0)
  }
})

it('複数組の同期で同じ送信を繰り返しても順番と内容を保つ', async () => {
  const { headers } = await ctx.login()
  const path = `${await playerFor(headers)}/sync`
  const blocks = Array.from({ length: 16 }, (_, i) => ({ ...block, key: i.toString(16).padStart(32, '0') }))
  for (let i = 0; i < 2; i++) {
    const result = await (await call(path, headers, 'POST', { after: 0, blocks })).json<SyncReply>()
    expect(result.blocks.map((row) => ({ key: row.key, data: row.data.toLowerCase() }))).toEqual(blocks)
  }
})

it('不正な成績や設定、過大な本文を保存しない', async () => {
  const { headers } = await ctx.login()
  const path = `${await playerFor(headers)}/sync`
  for (const body of [
    null,
    {},
    { after: -1 },
    { after: 0, blocks: {} },
    { after: 0, blocks: Array(17).fill(block) },
    { after: 0, blocks: [block, null] },
    { after: 0, blocks: [block, { ...block, key: 'bad' }] },
    { after: 0, blocks: [block, { ...block, data: '4b010100ff010000' }] },
    { after: 0, blocks: [{ ...block, data: 'f' }] },
    { after: 0, levels: 'x' },
    { after: 0, levels: [null] },
    { after: 0, levels: [{ ...level, level: 101 }] },
    { after: 0, levels: [{ ...level, color: '紫' }] },
    { after: 0, blocks: [block], large: 'x'.repeat(100000) },
  ]) {
    expect((await call(path, headers, 'POST', body)).status).toBe(400)
  }
  expect(await (await call(path, headers, 'POST', { after: 0 })).json()).toEqual({
    blocks: [],
    levels: [],
    more: false,
  })
})
