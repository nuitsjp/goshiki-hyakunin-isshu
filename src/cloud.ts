import { type DBSchema, type IDBPDatabase, type IDBPTransaction, wrap } from 'idb'
import type { Color } from './game'
import type { Manual } from './Lobby'
import { blockSize, pack, unpack } from './packed'
import { openDatabase, type Entry } from './records'
import {
  bytes,
  hex,
  uploadLimit,
  type Block,
  type Setting,
  type SyncReply,
  type SyncRequest,
} from './syncTypes'

export type Profile = { owner: string; player: number }
type Pending = Block & { sealed?: boolean; guestEnd?: number }
type State = Profile & {
  after: number
  queue: Pending[]
  levels: Setting[]
  dirty: Color[]
}
interface Storage extends DBSchema {
  profiles: { key: number; value: State }
  results: { key: number; value: Entry }
  history: { key: [number, number]; value: { player: number; seq: number; data: Uint8Array } }
}

const stores = ['profiles', 'results', 'history'] as const
type Mode = 'readonly' | 'readwrite'
type Transaction<M extends Mode> = IDBPTransaction<Storage, typeof stores, M>
const range = (id: number) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])
const nonce = () => crypto.randomUUID().replaceAll('-', '')
const hasChanges = (state: State) => !!(state.queue.length || state.dirty.length)

async function transaction<T, M extends Mode>(mode: M, work: (tx: Transaction<M>) => Promise<T>) {
  const db = wrap(await openDatabase()) as IDBPDatabase<Storage>
  const tx = db.transaction(stores, mode)
  try {
    const result = await work(tx)
    await tx.done
    return result
  } catch (error) {
    try {
      tx.abort()
    } catch {
      /* すでに中断済み */
    }
    await tx.done.catch(() => {})
    throw error
  } finally {
    db.close()
  }
}

function owned(state: State | undefined, profile: Profile) {
  if (!state || state.owner !== profile.owner) throw Error('プロフィールを選び直してください。')
  return state
}

async function current<M extends Mode>(tx: Transaction<M>, profile: Profile) {
  return owned(await tx.objectStore('profiles').get(profile.player), profile)
}

export async function openPlayer(profile: Profile) {
  return transaction('readwrite', async (tx) => {
    const profiles = tx.objectStore('profiles')
    const existing = await profiles.get(profile.player)
    if (existing) {
      owned(existing, profile)
      return
    }
    await profiles.add({ ...profile, after: 0, queue: [], levels: [], dirty: [] })
  })
}

export async function readPlayer(profile: Profile) {
  const { state, rows } = await transaction('readonly', async (tx) => {
    const state = await current(tx, profile)
    const rows = await tx.objectStore('history').getAll(range(profile.player))
    return { state, rows }
  })
  // 通信が遅れた端末の分も遊んだ順に並べる。同時刻ならサーバー採番順を保つ。
  const history = rows.flatMap((row) => unpack(row.data)).concat(state.queue.flatMap((row) => row.entries))
  history.sort((a, b) => (a.at ?? 0) - (b.at ?? 0)).reverse()
  const manual: Manual = {}
  for (const { color, level } of state.levels) if (level !== null) manual[color] = level
  return { history, manual, pending: hasChanges(state) }
}

export async function unsent(owner: string) {
  return transaction('readonly', async (tx) =>
    (await tx.objectStore('profiles').getAll())
      .filter((s) => s.owner === owner && hasChanges(s))
      .map((s) => s.player),
  )
}

// サーバーで削除を確認した対象だけ、未送信分を含めて消去する。
// 未確認のゲスト記録はresultsに残る。
export async function dropLocal(owner: string, deleted?: number | 'account') {
  return transaction('readwrite', async (tx) => {
    const profiles = tx.objectStore('profiles')
    const targets = (await profiles.getAll()).filter(
      (s) => s.owner === owner && (typeof deleted !== 'number' || s.player === deleted),
    )
    if (deleted === undefined && targets.some(hasChanges))
      throw Error('未送信の記録があります。同期後にもう一度お試しください。')
    for (const state of targets) {
      await profiles.delete(state.player)
      await tx.objectStore('history').delete(range(state.player))
    }
  })
}

export function append(profile: Profile, entry: Entry) {
  return transaction('readwrite', async (tx) => {
    const state = await current(tx, profile)
    const last = state.queue.at(-1)
    if (last && !last.sealed && last.entries.length < blockSize) last.entries.push(entry)
    else state.queue.push({ key: nonce(), entries: [entry] })
    await tx.objectStore('profiles').put(state)
  })
}

export function changeLevel(profile: Profile, color: Color, level?: number) {
  return transaction('readwrite', async (tx) => {
    const state = await current(tx, profile)
    const at = Math.max(Date.now(), (state.levels.find((item) => item.color === color)?.at ?? 0) + 1)
    state.levels = state.levels.filter((item) => item.color !== color)
    state.levels.push({ color, level: level ?? null, at })
    if (!state.dirty.includes(color)) state.dirty.push(color)
    await tx.objectStore('profiles').put(state)
  })
}

export function guestSummary() {
  return transaction('readonly', async (tx) => {
    const guest = tx.objectStore('results')
    const [entries, last] = await Promise.all([guest.getAll(), guest.openKeyCursor(null, 'prev')])
    const games = entries.filter((entry) => 'rounds' in entry).length
    return { games, answers: entries.length - games, through: last?.key ?? 0 }
  })
}

export function importGuest(profile: Profile, through: number) {
  return transaction('readwrite', async (tx) => {
    const state = await current(tx, profile)
    const profiles = tx.objectStore('profiles')
    const importing = (await profiles.getAll()).find((s) => s.queue.some((item) => item.guestEnd))
    if (importing) {
      if (importing.player !== profile.player)
        throw Error('別のプロフィールへの取り込みを先に完了してください。')
      return
    }
    const guest = tx.objectStore('results')
    // 確認画面の集計後に別タブで増えた記録を取り込み対象に含めない。
    const confirmed = IDBKeyRange.upperBound(through)
    const [entries, keys] = await Promise.all([guest.getAll(confirmed), guest.getAllKeys(confirmed)])
    for (let start = 0; start < entries.length; start += blockSize) {
      const part = entries.slice(start, start + blockSize)
      state.queue.push({ key: nonce(), entries: part, sealed: true, guestEnd: keys[start + part.length - 1] })
    }
    await profiles.put(state)
  })
}

async function outgoing(profile: Profile): Promise<SyncRequest> {
  return transaction('readwrite', async (tx) => {
    const state = await current(tx, profile)
    const blocks = []
    // 本文上限96 KiBのうち、送信番号・レベル設定・JSONの記号に4 KiBを残す。
    let remaining = 92 * 1024
    let changed = false
    for (const pending of state.queue.slice(0, uploadLimit)) {
      const data = hex(pack(pending.entries))
      if (data.length > remaining) break
      remaining -= data.length
      blocks.push({ key: pending.key, data })
      // 応答を失っても同じキー・同じ内容を送るため、送信する全組を固定する。
      if (!pending.sealed) changed = true
      pending.sealed = true
    }
    if (changed) await tx.objectStore('profiles').put(state)
    return {
      after: state.after,
      blocks,
      levels: state.levels.filter((s) => state.dirty.includes(s.color)),
    }
  })
}

async function receive(profile: Profile, input: SyncRequest, result: SyncReply) {
  const blocks = result.blocks.map((row) => ({ ...row, data: bytes(row.data) }))
  if (result.more && !blocks.length) throw Error('続きの記録を取得できませんでした。')
  for (const setting of input.levels ?? []) {
    if (!result.levels.some((remote) => remote.color === setting.color && remote.at >= setting.at))
      throw Error('レベル設定の保存を確認できませんでした。')
  }
  let after = input.after
  for (const { seq, data } of blocks) {
    if (!Number.isSafeInteger(seq) || seq <= after) throw Error('記録の順序を確認できませんでした。')
    after = seq
    unpack(data)
  }
  return transaction('readwrite', async (tx) => {
    const state = await current(tx, profile)
    const queue = state.queue
    const dirty = state.dirty.length
    let changed = false
    let guestEnd = 0
    for (const { seq, key, data } of blocks) {
      if (seq <= state.after) continue
      await tx.objectStore('history').put({ player: profile.player, seq, data })
      changed = true
      state.after = seq
      if (queue[0]?.key === key) {
        const sent = pack(queue[0].entries)
        if (sent.length !== data.length || !sent.every((b, i) => b === data[i]))
          throw Error('送った記録と保存内容が一致しません。')
        if (queue[0].guestEnd) guestEnd = queue[0].guestEnd
        queue.shift()
      }
    }
    for (const remote of result.levels) {
      const local = state.levels.find((level) => level.color === remote.color)
      if (local && remote.at < local.at) continue
      if (local?.at !== remote.at || local.level !== remote.level) {
        state.levels = state.levels.filter((level) => level.color !== remote.color)
        state.levels.push(remote)
        changed = true
      }
      state.dirty = state.dirty.filter((color) => color !== remote.color)
    }
    if (!result.more && input.blocks?.some((block) => block.key === queue[0]?.key))
      throw Error('保存の確認ができませんでした。')
    if (guestEnd) await tx.objectStore('results').delete(IDBKeyRange.upperBound(guestEnd))
    if (changed || state.dirty.length !== dirty) await tx.objectStore('profiles').put(state)
    return { changed, more: result.more || hasChanges(state) }
  })
}

export async function synchronize(profile: Profile, send: (req: SyncRequest) => Promise<SyncReply>) {
  let changed = false
  for (;;) {
    const input = await outgoing(profile)
    const result = await receive(profile, input, await send(input))
    changed ||= result.changed
    if (!result.more) return changed
  }
}
