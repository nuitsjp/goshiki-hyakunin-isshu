import type { FamilyUser, Player } from './familyTypes'
import type { SyncReply, SyncRequest } from './syncTypes'

export class LoginRequired extends Error {}
export class PlayerRemoved extends Error {
  readonly player: number
  constructor(player: number) {
    super('このプロフィールは削除されました。')
    this.player = player
  }
}

async function request<T>(path: string, method = 'GET', body?: unknown, owner?: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(owner ? { 'X-Karuta-User': owner } : {}) },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw Error('通信できませんでした。接続を確認し、もう一度お試しください。')
  }
  if (response.status === 401 || response.status === 403)
    throw new LoginRequired('もう一度ログインしてください。')
  if (response.status === 404 && path.startsWith('players/'))
    throw new PlayerRemoved(Number(path.split('/')[1]))
  if (response.status === 409) throw Error('プロフィールは6人までです。')
  if (response.status === 400 && path === 'auth/delete-user')
    throw new LoginRequired('削除するにはもう一度ログインしてください。')
  if (!response.ok) throw Error('サーバーで処理できませんでした。しばらくしてからもう一度お試しください。')
  if (response.status === 204) return undefined as T
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('この環境ではログインを利用できません。')
  return response.json<T>()
}

export function family() {
  return request<FamilyUser | null>('family')
}

export async function login() {
  const { url } = await request<{ url: string }>('auth/sign-in/social', 'POST', {})
  window.location.assign(url)
}

export function logout(owner: string, remove: boolean) {
  return request(remove ? 'auth/delete-user' : 'auth/sign-out', 'POST', {}, owner)
}

export function createPlayer(owner: string, name: string, avatar: number) {
  return request<Player>('players', 'POST', { name, avatar }, owner)
}

export function deletePlayer(owner: string, id: number) {
  return request(`players/${id}`, 'DELETE', undefined, owner)
}

export function exchange(owner: string, player: number, body: SyncRequest) {
  return request<SyncReply>(`players/${player}/sync`, 'POST', body, owner)
}
