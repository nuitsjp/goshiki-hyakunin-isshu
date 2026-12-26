import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, expect, it, vi } from 'vitest'
import { openDB } from 'idb'
import { type Answer, loadResults, saveResult } from '../src/records'
import {
  append,
  changeLevel,
  dropLocal,
  guestSummary,
  importGuest,
  openPlayer,
  readPlayer,
  synchronize,
  unsent,
} from '../src/cloud'
import { pack, unpack } from '../src/packed'
import type { Block, SyncReply, SyncRequest } from '../src/syncTypes'

const a = { owner: 'one', player: 1 }
const b = { owner: 'one', player: 2 }
const c = { owner: 'two', player: 3 }
const answer = (at: number): Answer => ({ color: '青', id: 3, correct: true, hint: false, ms: 2020, at })
function row({ key, entries }: Block, seq: number) {
  return { key, seq, data: Buffer.from(pack(entries)).toString('hex') }
}
const reply = (params: SyncRequest): SyncReply => ({
  blocks: (params.blocks ?? []).map((block, i) => ({ ...block, seq: params.after + i + 1 })),
  levels: params.levels ?? [],
  more: false,
})

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  await openPlayer(a)
  await openPlayer(b)
  await openPlayer(c)
})

it('新しい遊びをゲストから取り込み、空の端末でも種類と記録を復元する', async () => {
  const game = {
    color: '青',
    level: 1,
    player: 17,
    cpu: 0,
    won: true,
    rounds: Array.from({ length: 17 }, (_, i) => ({ id: i + 1, ms: 900, taken: true, fault: false })),
  }
  const entries = [
    ...(['teach', 'listen', 'flick', 'trip'] as const).map((play, i) => ({ ...answer(i + 1), play })),
    { ...game, special: 'pair' as const, at: 5 },
    { ...game, special: 'echo' as const, at: 6 },
  ]
  for (const entry of entries) await saveResult(entry)
  const summary = await guestSummary()
  expect(summary).toMatchObject({ games: 2, answers: 4 })
  await importGuest(a, summary.through)
  let saved: SyncReply = { blocks: [], levels: [], more: false }
  await synchronize(a, async (req) => {
    saved = reply(req)
    return saved
  })
  await dropLocal(a.owner)
  await openPlayer(a)
  await synchronize(a, async () => saved)
  expect((await readPlayer(a)).history).toStrictEqual(entries.reverse())
})

it('既存のプロフィールを再び開くときは未送信データを含む行を一度だけ読む', async () => {
  const get = vi.spyOn(IDBObjectStore.prototype, 'get')
  await openPlayer(a)
  expect(get).toHaveBeenCalledOnce()
  get.mockRestore()
})

it('履歴、未送信一覧、ゲスト集計の読み込みに書き込み用のロックを取らない', async () => {
  const start = vi.spyOn(IDBDatabase.prototype, 'transaction')
  await Promise.all([readPlayer(a), unsent(a.owner), guestSummary()])
  expect(start.mock.calls.map(([, mode]) => mode)).toEqual(['readonly', 'readonly', 'readonly'])
  start.mockRestore()
})

it('履歴と設定の差分がない同期ではプロフィールを書き直さない', async () => {
  const state: SyncReply = { levels: [{ color: '青', level: 7, at: 100 }], blocks: [], more: false }
  await synchronize(a, async () => state)
  const put = vi.spyOn(IDBObjectStore.prototype, 'put')
  const changed = await synchronize(a, async () => state)
  expect(put).not.toHaveBeenCalled()
  expect(changed).toBe(false)
  put.mockRestore()
})

it('同期済みの端末キャッシュもD1と同じバイナリで保持する', async () => {
  await append(a, answer(8))
  await synchronize(a, async (req) => reply(req))
  const db = await openDB('goshiki-hyakunin-isshu-records', 2)
  const rows = await db.getAll('history')
  db.close()
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({ player: 1, seq: 1 })
  expect(ArrayBuffer.isView(rows[0].data)).toBe(true)
  expect([...rows[0].data]).toEqual([...pack([answer(8)])])
  expect((await readPlayer(a)).history).toStrictEqual([answer(8)])
})

it('応答が壊れた場合や送信内容が一致しない場合はゲストと未送信データを残す', async () => {
  await saveResult(answer(10))
  await importGuest(a, (await guestSummary()).through)
  for (const data of ['01', Buffer.from(pack([answer(99)])).toString('hex')]) {
    await expect(
      synchronize(a, async (req) => ({
        ...reply(req),
        blocks: [{ seq: 1, key: req.blocks?.[0].key ?? '', data }],
      })),
    ).rejects.toThrow()
    expect(await loadResults()).toEqual([answer(10)])
    expect(await unsent(a.owner)).toEqual([1])
  }
  await synchronize(a, async (req) => reply(req))
  expect(await loadResults()).toEqual([])
})

it('続きがあるのに空のページが返る場合は送信を繰り返さない', async () => {
  const send = vi
    .fn(async () => ({ blocks: [], more: false, levels: [] }))
    .mockResolvedValueOnce({ blocks: [], more: true, levels: [] })
  await expect(synchronize(a, send)).rejects.toThrow()
  expect(send).toHaveBeenCalledTimes(1)
})

it('設定の保存確認が欠けた返信では再送を繰り返さず、変更を端末に残す', async () => {
  await changeLevel(a, '緑', 22)
  const send = vi
    .fn(async (req: SyncRequest) => reply(req))
    .mockResolvedValueOnce({ blocks: [], levels: [], more: false })
  await expect(synchronize(a, send)).rejects.toThrow()
  expect(send).toHaveBeenCalledTimes(1)
  expect((await readPlayer(a)).manual).toEqual({ 緑: 22 })
  expect(await unsent(a.owner)).toEqual([a.player])
})

it('末尾が半端な16進データを拒否し、未受信のままにする', async () => {
  const item = row({ key: 'a', entries: [answer(12)] }, 1)
  const send = async () => ({ blocks: [{ ...item, data: `${item.data}0` }], levels: [], more: false })
  await expect(synchronize(a, send)).rejects.toThrow()
  expect((await readPlayer(a)).history).toEqual([])
})

it('2つのタブが並行して同じ返信を受けても記録は増えない', async () => {
  await append(a, answer(4))
  await synchronize(a, async (req) => {
    await synchronize(a, async (other) => reply(other))
    return reply(req)
  })
  expect((await readPlayer(a)).history).toEqual([answer(4)])
})

it('ゲスト用の旧データベースはそのままアップグレードし、取り込みに同意するまでは送らない', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  const legacy = await openDB('goshiki-hyakunin-isshu-records', 1, {
    upgrade(db) {
      db.createObjectStore('results', { autoIncrement: true })
    },
  })
  await legacy.add('results', answer(7))
  legacy.close()
  await openPlayer(a)
  const send = vi.fn(async (input: SyncRequest) => reply(input))
  await synchronize(a, send)
  expect(send.mock.calls[0][0].blocks).toEqual([])
  expect((await readPlayer(a)).history).toEqual([])
  expect(await loadResults()).toEqual([answer(7)])
})

it('オフライン中の練習をまとめ、再読み込みや端末内のユーザー切替で混ぜない', async () => {
  for (let i = 1; i <= 51; i++) await append(a, answer(i))
  await openPlayer(a)
  expect((await readPlayer(a)).history[0]).toEqual(answer(51))
  expect((await readPlayer(b)).history).toEqual([])
  expect(await unsent(a.owner)).toEqual([a.player])
  expect(await unsent(c.owner)).toEqual([])
  const send = vi.fn(async (input: SyncRequest) => reply(input))
  await synchronize(a, send)
  expect(send).toHaveBeenCalledOnce()
  expect(send.mock.calls[0][0].blocks?.map((b) => unpack(Buffer.from(b.data, 'hex')).length)).toEqual([50, 1])
  expect(await unsent(a.owner)).toEqual([])
  expect((await readPlayer(a)).history).toHaveLength(51)
  await expect(readPlayer({ ...a, owner: 'two' })).rejects.toThrow()
  await expect(openPlayer({ ...a, owner: 'two' })).rejects.toThrow()
})

it('送信中に追加した回答を守り、失われた応答は同じキー・内容で再送する', async () => {
  await append(a, answer(1))
  let first: SyncRequest | undefined
  await expect(
    synchronize(a, async (input) => {
      first = input
      await append(a, answer(2))
      throw Error('中断')
    }),
  ).rejects.toThrow('中断')
  const send = vi.fn(async (input: SyncRequest) => reply(input))
  await synchronize(a, send)
  expect(send).toHaveBeenCalledOnce()
  const [retry, added] = send.mock.calls[0][0].blocks ?? []
  expect(first?.blocks).toEqual([retry])
  expect(retry.key).not.toEqual(added.key)
  expect(unpack(Buffer.from(added.data, 'hex'))).toEqual([answer(2)])
  expect((await readPlayer(a)).history).toEqual([answer(2), answer(1)])
})

it('長い試合をまとめてもリクエスト上限を超えず、全件を再現する', async () => {
  const db = await openDB('goshiki-hyakunin-isshu-records', 2)
  const tx = db.transaction('results', 'readwrite')
  const rounds = Array.from({ length: 17 }, (_, i) => ({
    id: i + 1,
    ms: 12345,
    taken: true,
    fault: false,
    skipped: false,
  }))
  for (let i = 0; i < 800; i++)
    await tx.store.add({
      color: '青',
      level: 100,
      player: 17,
      cpu: 0,
      won: true,
      rounds,
      at: 1700000000000 + i,
    })
  await tx.done
  db.close()
  await importGuest(a, (await guestSummary()).through)
  const send = vi.fn(async (req: SyncRequest) => {
    expect(new TextEncoder().encode(JSON.stringify(req)).length).toBeLessThan(96 * 1024)
    return reply(req)
  })
  await synchronize(a, send)
  expect(send).toHaveBeenCalledTimes(2)
  expect((await readPlayer(a)).history).toHaveLength(800)
})

it('別端末からの履歴を続きから取得し、到着が前後しても遊んだ順に復元する', async () => {
  await append(a, answer(10))
  await synchronize(a, async (req) => reply(req))
  const send = vi.fn(async (req: SyncRequest) => {
    if (req.after === 1)
      return { blocks: [row({ key: 'a', entries: [answer(30)] }, 12)], levels: [], more: true }
    return { blocks: [row({ key: 'b', entries: [answer(9), answer(9)] }, 14)], levels: [], more: false }
  })
  await synchronize(a, send)
  expect(send.mock.calls.map(([r]) => r.after)).toEqual([1, 12])
  expect((await readPlayer(a)).history.map((e) => e.at)).toEqual([30, 10, 9, 9])
  await synchronize(a, async (r) => {
    expect(r.after).toBe(14)
    return reply(r)
  })
})

it('手動設定は色と子供ごとに分け、送信中の変更と「おまかせ」を保持する', async () => {
  await changeLevel(a, '黄', 3)
  await changeLevel(a, '黄', 4)
  await changeLevel(b, '青', 8)
  const send = vi.fn(async (req: SyncRequest) => {
    if (req.levels?.[0]?.level === 4) await changeLevel(a, '黄', undefined)
    return { ...reply(req), levels: [...(req.levels ?? []), { color: '青' as const, level: 7, at: 123 }] }
  })
  await synchronize(a, send)
  expect(send.mock.calls.map(([r]) => r.levels?.[0].level)).toEqual([4, null])
  expect((await readPlayer(a)).manual).toEqual({ 青: 7 })
  expect((await readPlayer(b)).manual).toEqual({ 青: 8 })
  expect(await unsent(a.owner)).toEqual([2])
})

it('ゲスト成績を一度だけ取り込み、通信中に別タブで増えた分はゲストに残す', async () => {
  await saveResult(answer(1))
  await saveResult(answer(2))
  const guest = await guestSummary()
  await importGuest(a, guest.through)
  await expect(
    synchronize(a, async () => {
      throw Error('未完了')
    }),
  ).rejects.toThrow()
  expect(await loadResults()).toHaveLength(2)
  await expect(importGuest(b, guest.through)).rejects.toThrow()
  await importGuest(a, guest.through)
  await saveResult(answer(3))
  await synchronize(a, async (req) => reply(req))
  expect(await loadResults()).toEqual([answer(3)])
  expect((await readPlayer(a)).history).toEqual([answer(2), answer(1)])
  await importGuest(b, (await guestSummary()).through)
  await synchronize(b, async (req) => reply(req))
  expect((await readPlayer(b)).history).toEqual([answer(3)])
  expect(await loadResults()).toEqual([])
})

it('取り込み待ちはゲストの履歴を複製せず、確認した範囲だけを再送する', async () => {
  const db = await openDB('goshiki-hyakunin-isshu-records', 2)
  const tx = db.transaction('results', 'readwrite')
  for (let i = 1; i <= 51; i++) await tx.store.add(answer(i), i * 2)
  await tx.done
  const { through } = await guestSummary()
  await saveResult(answer(999))
  await append(a, answer(0))
  await importGuest(a, through)
  const { queue } = await db.get('profiles', a.player)
  db.close()
  expect(queue).toHaveLength(3)
  for (const group of queue.slice(1)) expect(group).not.toHaveProperty('entries')
  await append(a, answer(52))
  const expected = Array.from({ length: 53 }, (_, i) => answer(52 - i))
  expect((await readPlayer(a)).history).toStrictEqual(expected)
  let sent: SyncRequest | undefined
  await expect(
    synchronize(a, async (req) => {
      sent = req
      throw Error('中断')
    }),
  ).rejects.toThrow('中断')
  await synchronize(a, async (req) => {
    expect(req).toEqual(sent)
    expect(req.blocks?.map((b) => unpack(Buffer.from(b.data, 'hex')).length)).toEqual([1, 50, 1, 1])
    return reply(req)
  })
  expect((await readPlayer(a)).history).toStrictEqual(expected)
  expect(await loadResults()).toEqual([answer(999)])
})

it('ゲストの各組は1回の通信につきまとめて一度だけ読み、送信した内容と照合する', async () => {
  for (let i = 0; i < 101; i++) await saveResult(answer(i))
  const { through } = await guestSummary()
  const getAll = vi.spyOn(IDBObjectStore.prototype, 'getAll')
  try {
    await importGuest(a, through)
    await synchronize(a, async (req) => {
      const result = reply(req)
      for (const block of result.blocks) block.data = block.data.toUpperCase()
      return result
    })
    expect(
      getAll.mock.instances.filter((store) => store instanceof IDBObjectStore && store.name === 'results'),
    ).toHaveLength(1)
  } finally {
    getAll.mockRestore()
  }
  expect((await readPlayer(a)).history).toHaveLength(101)
})

it('別タブが取り込みを始めた後に先行する同期が返っても、ゲストの原文と照合する', async () => {
  await saveResult(answer(17))
  await synchronize(a, async (input) => {
    expect(input.blocks).toHaveLength(0)
    await importGuest(a, (await guestSummary()).through)
    let saved = reply(input)
    await expect(
      synchronize(a, async (req) => {
        saved = reply(req)
        throw Error('応答待ち')
      }),
    ).rejects.toThrow('応答待ち')
    return saved
  })
  expect(await loadResults()).toEqual([])
  expect((await readPlayer(a)).history).toStrictEqual([answer(17)])
})

it('履歴を含む形式で保存済みの取り込みも同じ送信番号で再開する', async () => {
  await saveResult(answer(22))
  const db = await openDB('goshiki-hyakunin-isshu-records', 2)
  const state = await db.get('profiles', a.player)
  const key = 'f'.repeat(32)
  state.queue.push({ key, entries: [answer(22)], guestEnd: 1, sealed: true })
  await db.put('profiles', state)
  db.close()
  expect((await readPlayer(a)).history).toStrictEqual([answer(22)])
  await synchronize(a, async (input) => {
    expect(input.blocks?.[0]?.key).toBe(key)
    return reply(input)
  })
  expect(await loadResults()).toEqual([])
  expect((await readPlayer(a)).history).toStrictEqual([answer(22)])
})

it('取り込み時に複数回の送信が必要でも、未確認の部分は消さない', async () => {
  const db = await openDB('goshiki-hyakunin-isshu-records', 2)
  const tx = db.transaction('results', 'readwrite')
  for (let i = 0; i < 801; i++) await tx.store.add(answer(i))
  await tx.done
  db.close()
  await importGuest(a, (await guestSummary()).through)
  await expect(
    synchronize(a, async (req) => {
      if (req.after > 0) throw Error('未完了')
      return reply(req)
    }),
  ).rejects.toThrow()
  expect(await loadResults()).toEqual([answer(800)])
  await synchronize(a, async (req) => reply(req))
  expect(await loadResults()).toHaveLength(0)
  expect((await readPlayer(a)).history).toHaveLength(801)
})

it('まとめて送った途中の内容が壊れていたら、確認前の全組を保持する', async () => {
  for (let i = 0; i < 51; i++) await saveResult(answer(i))
  await importGuest(a, (await guestSummary()).through)
  await expect(
    synchronize(a, async (req) => {
      const r = reply(req)
      r.blocks[1].data = Buffer.from(pack([answer(999)])).toString('hex')
      return r
    }),
  ).rejects.toThrow('送った記録と保存内容が一致しません')
  expect(await loadResults()).toHaveLength(51)
  expect((await readPlayer(a)).history).toHaveLength(51)
  await synchronize(a, async (req) => reply(req))
  expect(await loadResults()).toHaveLength(0)
  expect((await readPlayer(a)).history).toHaveLength(51)
})

it('ログアウト時は未同期のまま消さず、同期済みの対象家族だけ消去する', async () => {
  await append(a, answer(1))
  await append(b, answer(2))
  await append(c, answer(3))
  await expect(dropLocal(a.owner)).rejects.toThrow()
  await synchronize(a, async (req) => reply(req))
  await dropLocal(a.owner, a.player)
  await expect(readPlayer(a)).rejects.toThrow()
  await synchronize(b, async (req) => reply(req))
  await dropLocal(a.owner)
  await expect(readPlayer(b)).rejects.toThrow()
  await openPlayer(a)
  expect((await readPlayer(a)).history).toEqual([])
  expect((await readPlayer(c)).history).toEqual([answer(3)])
})
