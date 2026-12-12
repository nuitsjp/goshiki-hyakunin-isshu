// @vitest-environment node
import { createSign, generateKeyPairSync } from 'node:crypto'
import { afterAll, beforeAll, afterEach, expect, it, vi } from 'vitest'
import { handle } from '../server/api'
import { localDatabase } from './localD1'

let context: Awaited<ReturnType<typeof localDatabase>>
const origin = 'https://karuta.example.org'

beforeAll(async () => {
  context = await localDatabase()
})

afterAll(() => context?.dispose())
afterEach(() => vi.unstubAllGlobals())

function token(
  payload: Record<string, unknown>,
  privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'],
) {
  const encode = (value: string | object) =>
    Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url')
  const header = encode({ alg: 'RS256', kid: 'test-key', typ: 'JWT' })
  const body = encode(payload)
  const signingInput = `${header}.${body}`
  const signer = createSign('RSA-SHA256')
  signer.update(signingInput)
  signer.end()
  return `${signingInput}.${signer.sign(privateKey).toString('base64url')}`
}

function cookie(response: Response) {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .join('; ')
}

async function request(path: string, init: RequestInit = {}) {
  return handle(new Request(origin + path, init), context.env)
}

it('Google OAuthを一往復し、再ログインしても資格情報や画像を保存しない', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', use: 'sig', alg: 'RS256' }
  const now = Math.floor(Date.now() / 1000)
  const idToken = token(
    {
      iss: 'https://accounts.google.com',
      aud: context.env.GOOGLE_CLIENT_ID,
      sub: 'google-user-1',
      email: 'parent@example.org',
      email_verified: true,
      name: 'Google側の名前',
      picture: 'https://example.invalid/avatar.png',
      iat: now,
      exp: now + 3600,
    },
    privateKey,
  )
  const google = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === 'https://oauth2.googleapis.com/token') {
      return Response.json({
        access_token: 'test-access-token',
        token_type: 'Bearer',
        scope: 'openid email',
        id_token: idToken,
      })
    }
    if (url === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({ keys: [jwk] })
    throw new Error('想定外の外部通信')
  })
  vi.stubGlobal('fetch', google)

  let session = ''
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const started = await request('/api/auth/sign-in/social', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: '{}',
    })
    expect(started.status).toBe(200)
    const { url } = await started.json<{ url: string }>()
    const authorization = new URL(url)
    expect(authorization.searchParams.get('scope')?.split(' ').sort()).toEqual(['email', 'openid'])
    expect(authorization.searchParams.get('client_id')).toBe(context.env.GOOGLE_CLIENT_ID)

    const callback = await request(
      `/api/auth/callback/google?code=test-code-${attempt}&state=${authorization.searchParams.get('state')}`,
      {
        headers: { cookie: cookie(started) },
      },
    )
    expect(callback.status).toBe(302)
    expect(callback.headers.get('location')).toBe('/?family')
    session = cookie(callback)

    const family = await request('/api/family', { headers: { cookie: session } })
    expect(family.status).toBe(200)
    expect((await family.json<{ players: unknown[] }>()).players).toEqual([])
  }

  expect(await context.env.DB.prepare('SELECT count(*) AS count FROM "user"').first('count')).toBe(1)
  expect(await context.env.DB.prepare('SELECT name,image FROM "user"').first()).toEqual({
    name: '保護者',
    image: null,
  })
  expect(
    await context.env.DB.prepare('SELECT accessToken,refreshToken,idToken,scope FROM account').first(),
  ).toEqual({
    accessToken: null,
    refreshToken: null,
    idToken: null,
    scope: 'openid,email',
  })
  expect(
    google.mock.calls.filter(([input]) => String(input) === 'https://oauth2.googleapis.com/token'),
  ).toHaveLength(2)
})
