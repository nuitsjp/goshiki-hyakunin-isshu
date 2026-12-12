import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadResults, saveResult, summarize, type Result } from '../src/records'

const databaseName = 'goshiki-hyakunin-isshu-records'

const result = (overrides: Partial<Result> = {}): Result => ({
  color: 'あか',
  level: 1,
  won: true,
  player: 10,
  cpu: 5,
  rounds: [{ id: 1, taken: true, fault: false, ms: 1000 }],
  ...overrides,
})

const deleteDatabase = () =>
  new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(databaseName)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('データベースの削除がブロックされました'))
  })

afterEach(async () => {
  vi.unstubAllGlobals()
  await deleteDatabase()
})

describe('成績のIndexedDB入出力', () => {
  it('保存されていない場合は空配列を返す', async () => {
    await expect(loadResults()).resolves.toEqual([])
  })

  it('保存した成績を最新順で読み込む', async () => {
    const first = result({ level: 1 })
    const second = result({ level: 2, won: false })

    await saveResult(first)
    await saveResult(second)

    await expect(loadResults()).resolves.toEqual([second, first])
  })

  it('保存失敗をrejectする', async () => {
    const failure = new Error('IndexedDBを開けません')
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw failure
      },
    })

    await expect(saveResult(result())).rejects.toBe(failure)
  })

  it('IndexedDBの非同期オープン失敗をrejectする', async () => {
    const failure = new Error('IndexedDBのオープンに失敗しました')
    const request = {
      error: failure,
      onerror: null as ((event: Event) => void) | null,
      onsuccess: null as ((event: Event) => void) | null,
      onupgradeneeded: null as ((event: Event) => void) | null,
    }
    vi.stubGlobal('indexedDB', {
      open: () => {
        queueMicrotask(() => request.onerror?.(new Event('error')))
        return request
      },
    })

    await expect(loadResults()).rejects.toBe(failure)
  })

  it('保存トランザクションの失敗をrejectする', async () => {
    const failure = new Error('保存に失敗しました')
    const transaction = {
      error: failure,
      oncomplete: null as (() => void) | null,
      onerror: null as ((event: Event) => void) | null,
      onabort: null as ((event: Event) => void) | null,
      objectStore: () => ({
        add: () =>
          queueMicrotask(() => {
            transaction.onerror?.(new Event('error'))
            transaction.onabort?.(new Event('abort'))
          }),
      }),
    }
    const database = {
      close: vi.fn(),
      onversionchange: null as (() => void) | null,
      transaction: () => transaction,
    }
    const request = {
      result: database,
      error: null,
      onerror: null as ((event: Event) => void) | null,
      onsuccess: null as ((event: Event) => void) | null,
      onupgradeneeded: null as ((event: Event) => void) | null,
    }
    vi.stubGlobal('indexedDB', {
      open: () => {
        queueMicrotask(() => request.onsuccess?.(new Event('success')))
        return request
      },
    })

    await expect(saveResult(result())).rejects.toBe(failure)
    expect(database.close).toHaveBeenCalled()
  })

  it('読み込みトランザクションの失敗をrejectする', async () => {
    const failure = new Error('読み込みに失敗しました')
    const readRequest = {
      result: [],
      error: failure,
      onerror: null as ((event: Event) => void) | null,
      onsuccess: null as ((event: Event) => void) | null,
    }
    const transaction = {
      error: failure,
      onerror: null as ((event: Event) => void) | null,
      onabort: null as ((event: Event) => void) | null,
      objectStore: () => ({
        getAll: () => {
          queueMicrotask(() => {
            readRequest.onerror?.(new Event('error'))
            transaction.onerror?.(new Event('error'))
            transaction.onabort?.(new Event('abort'))
          })
          return readRequest
        },
      }),
    }
    const database = {
      close: vi.fn(),
      onversionchange: null as (() => void) | null,
      transaction: () => transaction,
    }
    const request = {
      result: database,
      error: null,
      onerror: null as ((event: Event) => void) | null,
      onsuccess: null as ((event: Event) => void) | null,
      onupgradeneeded: null as ((event: Event) => void) | null,
    }
    vi.stubGlobal('indexedDB', {
      open: () => {
        queueMicrotask(() => request.onsuccess?.(new Event('success')))
        return request
      },
    })

    await expect(loadResults()).rejects.toBe(failure)
    expect(database.close).toHaveBeenCalled()
  })
})

describe('成績の集計', () => {
  it('色に一致するゲーム数、勝利数、クリアレベルを集計する', () => {
    const results = [
      result({ color: 'あか', level: 3, won: true }),
      result({ color: 'あか', level: 1, won: true }),
      result({ color: 'あか', level: 3, won: true }),
      result({ color: 'あか', level: 2, won: false }),
      result({ color: 'あお', level: 5, won: true }),
    ]

    expect(summarize(results, 'あか')).toEqual({
      games: 4,
      wins: 3,
      cleared: [1, 3],
      weak: [],
    })
  })

  it('取れなかった差、同差のお手つき数、札番号の順に苦手札を返す', () => {
    const results = [
      result({
        rounds: [
          { id: 5, taken: false, fault: true, ms: null },
          { id: 5, taken: false, fault: true, ms: null },
          { id: 5, taken: true, fault: false, ms: 100 },
          { id: 7, taken: false, fault: false, ms: null },
          { id: 7, taken: false, fault: false, ms: null },
          { id: 7, taken: true, fault: false, ms: 100 },
          { id: 9, taken: false, fault: false, ms: null },
          { id: 11, taken: false, fault: false, ms: null },
          { id: 11, taken: true, fault: false, ms: 100 },
        ],
      }),
      result({
        color: 'あか',
        won: false,
        rounds: [
          { id: 5, taken: false, fault: false, ms: null },
          { id: 7, taken: false, fault: false, ms: null },
          { id: 9, taken: false, fault: false, ms: null },
          { id: 11, taken: false, fault: false, ms: null },
        ],
      }),
      result({
        color: 'あお',
        rounds: [{ id: 1, taken: false, fault: true, ms: null }],
      }),
    ]

    expect(summarize(results, 'あか').weak).toEqual([5, 7, 9, 11])
  })

  it('一致する成績がなければ空の集計を返す', () => {
    expect(summarize([result({ color: 'あお' })], 'みどり')).toEqual({
      games: 0,
      wins: 0,
      cleared: [],
      weak: [],
    })
  })
})
