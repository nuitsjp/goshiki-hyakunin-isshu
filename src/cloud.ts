import { type DBSchema, type IDBPDatabase, type IDBPTransaction, wrap } from 'idb'
import type { Color } from './game'
import type { Manual } from './Lobby'
import { blockSize, pack, unpack } from './packed'
import { openDatabase, type Entry } from './records'
import { bytes, type Block, type Setting, type SyncReply, type SyncRequest } from './syncTypes'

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
type Transaction = IDBPTransaction<Storage, typeof stores, 'readwrite'>
const range = (id: number) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])
const nonce = () => crypto.randomUUID().replaceAll('-', '')
const hasChanges = (state: State) => !!(state.queue.length || state.dirty.length)

async function transaction<T>(work: (tx: Transaction) => Promise<T>) {
  const db = wrap(await openDatabase()) as IDBPDatabase<Storage>
  const tx = db.transaction(stores, 'readwrite')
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

async function current(tx: Transaction, profile: Profile) {
  const state = await tx.objectStore('profiles').get(profile.player)
  if (!state || state.owner !== profile.owner) throw Error('プロフィールを選び直してください。')
  return state
}

export async function openPlayer(profile: Profile) {
  return transaction(async (tx) => {
    const profiles = tx.objectStore('profiles')
    if (await profiles.get(profile.player)) {
      await current(tx, profile)
      return
    }
    await profiles.add({ ...profile, after: 0, queue: [], levels: [], dirty: [] })
  })
}

export async function readPlayer(profile: Profile) {
  return transaction(async (tx) => {
    const state = await current(tx, profile)
    const rows = await tx.objectStore('history').getAll(range(profile.player))
    // 通信が遅れた端末の分も遊んだ順に並べる。同時刻ならサーバー採番順を保つ。
    const history = rows.flatMap((row) => unpack(row.data)).concat(state.queue.flatMap((row) => row.entries))
    history.sort((a, b) => (a.at ?? 0) - (b.at ?? 0)).reverse()
    const manual: Manual = {}
    for (const { color, level } of state.levels) if (level !== null) manual[color] = level
    return { history, manual, pending: hasChanges(state) }
  })
}

export async function unsent(owner: string) {
  return transaction(async (tx) =>
    (await tx.objectStore('profiles').getAll())
      .filter((s) => s.owner === owner && hasChanges(s))
      .map((s) => s.player),
  )
}

// サーバーで削除を確認したプロフィールだけは、別端末からも消去を反映する。
// 未確認のゲスト記録はresultsに残る。
export async function dropLocal(owner: string, deletedPlayer?: number) {
  return transaction(async (tx) => {
    const profiles = tx.objectStore('profiles')
    const targets = (await profiles.getAll()).filter(
      (s) => s.owner === owner && (deletedPlayer === undefined || s.player === deletedPlayer),
    )
    if (deletedPlayer === undefined && targets.some(hasChanges))
      throw Error('未送信の記録があります。同期後にもう一度お試しください。')
    for (const state of targets) {
      await profiles.delete(state.player)
      await tx.objectStore('history').delete(range(state.player))
    }
  })
}

export function append(profile: Profile, entry: Entry) {
  return transaction(async (tx) => {
    const state = await current(tx, profile)
    const last = state.queue.at(-1)
    if (last && !last.sealed && last.entries.length < blockSize) last.entries.push(entry)
    else state.queue.push({ key: nonce(), entries: [entry] })
    await tx.objectStore('profiles').put(state)
  })
}

export function changeLevel(profile: Profile, color: Color, level?: number) {
  return transaction(async (tx) => {
    const state = await current(tx, profile)
    const at = Math.max(Date.now(), (state.levels.find((item) => item.color === color)?.at ?? 0) + 1)
    state.levels = state.levels.filter((item) => item.color !== color)
    state.levels.push({ color, level: level ?? null, at })
    if (!state.dirty.includes(color)) state.dirty.push(color)
    await tx.objectStore('profiles').put(state)
  })
}

export function importGuest(profile: Profile) {
  return transaction(async (tx) => {
    const state = await current(tx, profile)
    const profiles = tx.objectStore('profiles')
    const importing = (await profiles.getAll()).find((s) => s.queue.some((item) => item.guestEnd))
    if (importing) {
      if (importing.player !== profile.player)
        throw Error('別のプロフィールへの取り込みを先に完了してください。')
      return
    }
    const guest = tx.objectStore('results')
    const [entries, keys] = await Promise.all([guest.getAll(), guest.getAllKeys()])
    for (let start = 0; start < entries.length; start += blockSize) {
      const part = entries.slice(start, start + blockSize)
      state.queue.push({ key: nonce(), entries: part, sealed: true, guestEnd: keys[start + part.length - 1] })
    }
    await profiles.put(state)
  })
}

async function outgoing(profile: Profile): Promise<SyncRequest> {
  return transaction(async (tx) => {
    const state = await current(tx, profile)
    const pending = state.queue[0]
    // 送信後に応答を失っても、同じキーと同じ内容を再送する。
    if (pending && !pending.sealed) {
      pending.sealed = true
      await tx.objectStore('profiles').put(state)
    }
    return {
      after: state.after,
      block: pending && { key: pending.key, entries: pending.entries },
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
  return transaction(async (tx) => {
    const state = await current(tx, profile)
    const queue = state.queue
    for (const { seq, key, data } of blocks) {
      if (seq <= state.after) continue
      await tx.objectStore('history').put({ player: profile.player, seq, data })
      state.after = seq
      if (queue[0]?.key === key) {
        const sent = pack(queue[0].entries)
        if (sent.length !== data.length || !sent.every((b, i) => b === data[i]))
          throw Error('送った記録と保存内容が一致しません。')
        const guestEnd = queue[0].guestEnd
        if (guestEnd) await tx.objectStore('results').delete(IDBKeyRange.upperBound(guestEnd))
        queue.shift()
      }
    }
    for (const remote of result.levels) {
      const local = state.levels.find((level) => level.color === remote.color)
      if (local && remote.at < local.at) continue
      state.levels = state.levels.filter((level) => level.color !== remote.color)
      state.levels.push(remote)
      state.dirty = state.dirty.filter((color) => color !== remote.color)
    }
    if (!result.more && input.block && queue[0]?.key === input.block.key)
      throw Error('保存の確認ができませんでした。')
    await tx.objectStore('profiles').put(state)
    return result.more || hasChanges(state)
  })
}

export async function synchronize(profile: Profile, send: (req: SyncRequest) => Promise<SyncReply>) {
  let more = true
  while (more) {
    const input = await outgoing(profile)
    more = await receive(profile, input, await send(input))
  }
}
