import { betterAuth } from 'better-auth'
import { avatars, type Player } from '../src/familyTypes'
import { authOptions } from './auth'
import { sync } from './sync'

function empty(status: number) {
  return new Response(null, { status })
}

async function jsonBody(request: Request) {
  const limit = 96 * 1024
  const reader = request.body?.getReader()
  if (!reader) throw new SyntaxError()
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      throw new RangeError()
    }
    text += decoder.decode(value, { stream: true })
  }
  return JSON.parse(text + decoder.decode())
}

async function createPlayer(db: D1Database, owner: string, body: Partial<Player> | null) {
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const avatar = body?.avatar
  if (
    !name ||
    name.length > 12 ||
    typeof avatar !== 'number' ||
    !Number.isInteger(avatar) ||
    !avatars[avatar]
  ) {
    return empty(400)
  }
  const player = await db
    .prepare(
      'INSERT INTO players(owner,name,avatar) SELECT ?1,?2,?3 WHERE (SELECT count(*) FROM players WHERE owner=?1)<6 RETURNING id,name,avatar',
    )
    .bind(owner, name, avatar)
    .first<Player>()
  return player ? Response.json(player, { status: 201 }) : empty(409)
}

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname, origin } = new URL(request.url)
  const path = pathname.slice('/api/'.length)
  const { method, headers } = request
  if (origin !== env.APP_ORIGIN) return empty(403)
  if (method !== 'GET') {
    if (headers.get('origin') !== env.APP_ORIGIN) return empty(403)
    if (headers.get('content-type')?.split(';')[0] !== 'application/json') return empty(415)
  }
  const db = env.DB
  if (!db || !env.BETTER_AUTH_SECRET || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return empty(503)
  const auth = betterAuth(authOptions(env))
  if (path.startsWith('auth/')) {
    if (method === 'GET' && path === 'auth/callback/google') return auth.handler(request)
    if (method !== 'POST' || !['auth/sign-in/social', 'auth/sign-out', 'auth/delete-user'].includes(path)) {
      return empty(404)
    }
    if (path === 'auth/delete-user' || path === 'auth/sign-out') {
      const session = await auth.api.getSession({ headers })
      if (!session || session.user.id !== headers.get('x-karuta-user')) return empty(403)
    }
    const params =
      path === 'auth/sign-in/social'
        ? { provider: 'google', callbackURL: '/?family', errorCallbackURL: '/?loginError' }
        : {}
    const forwarded = new Headers(headers)
    forwarded.delete('content-length')
    return auth.handler(
      new Request(request.url, { method, headers: forwarded, body: JSON.stringify(params) }),
    )
  }
  const session = await auth.api.getSession({ headers })
  if (method === 'GET' && path === 'family') {
    if (!session) return Response.json(null)
    const id = session.user.id
    const players = await db
      .prepare('SELECT id,name,avatar FROM players WHERE owner=? ORDER BY id')
      .bind(id)
      .all<Player>()
    return Response.json({ id, players: players.results })
  }
  if (!session) return empty(401)
  const owner = session.user.id
  if (headers.get('x-karuta-user') !== owner) return empty(403)
  if (method === 'POST' && path === 'players') return createPlayer(db, owner, await jsonBody(request))
  const history = /^players\/(\d+)\/sync$/.exec(path)
  if (method === 'POST' && history) return sync(db, owner, Number(history[1]), await jsonBody(request))
  const match = /^players\/(\d+)$/.exec(path)
  if (method === 'DELETE' && match) {
    const result = await db
      .prepare('DELETE FROM players WHERE owner=? AND id=?')
      .bind(owner, Number(match[1]))
      .run()
    return empty(result.meta.changes ? 204 : 404)
  }
  return empty(404)
}

export async function handle(request: Request, env: Env): Promise<Response> {
  let result: Response
  try {
    result = await route(request, env)
  } catch (error) {
    result = empty(error instanceof SyntaxError || error instanceof RangeError ? 400 : 500)
  }
  const response = new Response(result.body, result)
  response.headers.set('cache-control', 'private, no-store')
  return response
}
