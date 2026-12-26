import { describe, expect, it, vi } from 'vitest'
import { pack, unpack } from '../src/packed.ts'
import { bytes, hex } from '../src/syncTypes.ts'
import type { Answer, Result } from '../src/records.ts'

const colors = ['青', 'ピンク', '黄', '緑', 'オレンジ'] as const

const rounds = (colorIndex = 0): Result['rounds'] =>
  Array.from({ length: 17 }, (_, index) => ({
    id: colorIndex * 20 + index + 1,
    taken: index % 3 !== 1,
    fault: index % 5 === 0,
    ms: index % 3 === 1 ? null : index === 0 ? 0 : 800 + index * 137,
    ...(index % 4 === 0 ? { skipped: index % 8 === 0 } : {}),
  }))

const result = (overrides: Partial<Result> = {}): Result => ({
  at: 1_700_000_000_000,
  automatic: true,
  color: colors[0],
  level: 42,
  won: true,
  player: 9,
  cpu: 8,
  rounds: rounds(),
  ...overrides,
})

const answer = (overrides: Partial<Answer> = {}): Answer => ({
  color: colors[0],
  id: 1,
  correct: true,
  hint: false,
  ms: 0,
  at: 1_700_000_000_000,
  ...overrides,
})

const expectRangeError = (value: unknown) => expect(() => pack(value)).toThrow(RangeError)

it('同期の16進変換はバイトごとの数値文字列変換を省き、全256値を大小の英字から復元する', () => {
  const original = Uint8Array.from({ length: 256 }, (_, i) => i)
  const encoded = Buffer.from(original).toString('hex')
  const stringify = vi.spyOn(Number.prototype, 'toString')
  const parse = vi.spyOn(Number, 'parseInt')
  const result = hex(original)
  const decoded = bytes(encoded.toUpperCase())
  const conversions = stringify.mock.calls.length + parse.mock.calls.length
  stringify.mockRestore()
  parse.mockRestore()
  expect(conversions).toBe(0)
  expect(result).toBe(encoded)
  expect(decoded).toStrictEqual(original)
  expect(bytes(encoded)).toStrictEqual(original)
  for (const bad of ['', '0', '0g', 'ａｂ', '00 0']) expect(() => bytes(bad)).toThrow(RangeError)
})

describe('成績のバイナリ化', () => {
  it('20問分は時刻の差分で150バイト以内に収まり、端末の時計が戻っても復元できる', () => {
    const entries = Array.from({ length: 20 }, (_, i) =>
      answer({ id: i + 1, at: 1_790_000_000_000 + 6300 * i, ms: 1223 }),
    )
    expect(pack(entries).length).toBeLessThanOrEqual(150)
    const mixed = [...entries, ...entries.toReversed(), answer({ at: Number.MAX_SAFE_INTEGER })]
    expect(unpack(pack(mixed))).toStrictEqual(mixed)
  })

  it('取れなかった札は通常1バイトで保存し、決定戦とスキップ有無を区別する', () => {
    const missed = Array.from({ length: 17 }, (_, i) => ({
      id: i + 1,
      taken: false,
      fault: !!(i % 2),
      ms: null,
    }))
    const game = result({ rounds: missed, won: false, player: 0, cpu: 8 })
    expect(pack([game]).length).toBeLessThanOrEqual(31)
    const extra = result({
      rounds: rounds(4),
      color: 'オレンジ',
      automatic: false,
      decider: { id: 100, taken: false, fault: true, skipped: true, ms: null },
    })
    expect(unpack(pack([game, extra]))).toStrictEqual([game, extra])
  })

  it('外部入力の型、欠けた札、可変長整数の破損を拒否する', () => {
    for (const entry of [
      null,
      1,
      { ...answer(), color: 0 },
      { ...result(), rounds: null },
      { ...result(), automatic: 2 },
      { ...result(), decider: null },
      { ...result(), rounds: [null, ...rounds().slice(1)] },
    ])
      expectRangeError([entry])
    const data = pack([result()])
    for (let i = 0; i < data.length; i++) expect(() => unpack(data.slice(0, i))).toThrow(RangeError)
    const bytes = pack([answer({ at: 0 })]).slice(0, -1)
    expect(() => unpack(new Uint8Array([...bytes, ...Array(9).fill(255), 1]))).toThrow(RangeError)
  })

  it('現行の17首対戦と決定戦を完全に復元する', () => {
    const original = result({
      decider: { id: 18, taken: true, fault: false, ms: 0, skipped: false },
    })

    const bytes = pack([original])

    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(bytes.length).toBeLessThanOrEqual(100)
    expect(unpack(bytes)).toEqual([original])
  })

  it('旧Resultの日時・自動対戦の欠落と、false値を区別して復元する', () => {
    const old = result({ at: undefined, automatic: undefined, decider: undefined })
    const manual = result({ automatic: false, won: false, player: 0, cpu: 17 })

    expect(unpack(pack([old, manual]))).toEqual([old, manual])
  })

  it('練習の0ミリ秒と長い時間、全色の札を可逆に保存する', () => {
    const entries = colors.map((color, index) =>
      answer({
        color,
        id: index * 20 + 20,
        correct: index % 2 === 0,
        hint: index % 2 === 1,
        ms: index === 0 ? 0 : 86_400_000 * index,
        at: 0,
      }),
    )

    expect(unpack(pack(entries))).toEqual(entries)
    expect(pack([entries[0]]).length).toBeLessThanOrEqual(13)
  })

  it('入力配列は1〜50件に限定する', () => {
    expectRangeError([])
    expectRangeError(Array.from({ length: 51 }, () => answer()))
    expectRangeError(undefined)
    expectRangeError({})
  })

  it('札の色とID、対戦中の重複を検証する', () => {
    expectRangeError([answer({ color: '黄', id: 1 })])
    expectRangeError([answer({ id: 0 })])
    expectRangeError([answer({ id: 101 })])
    expectRangeError([
      result({
        rounds: rounds().map((round, index) => (index === 16 ? { ...round, id: 1 } : round)),
      }),
    ])
    expectRangeError([result({ decider: { id: 1, taken: false, fault: false, ms: null } })])
    expectRangeError([result({ rounds: rounds().slice(0, 16) })])
    expectRangeError([result({ rounds: [...rounds(), { ...rounds()[0] }] })])
  })

  it('レベル、得点、日時、時間、フラグの境界を検証する', () => {
    expectRangeError([result({ level: 0 })])
    expectRangeError([result({ level: 101 })])
    expectRangeError([result({ player: -1 })])
    expectRangeError([result({ cpu: 18 })])
    expectRangeError([result({ at: -1 })])
    expectRangeError([result({ at: 1.5 })])
    expectRangeError([answer({ ms: -1 })])
    expectRangeError([answer({ ms: Number.MAX_SAFE_INTEGER + 1 })])
    expectRangeError([answer({ correct: 1 as never })])
    expectRangeError([answer({ hint: undefined as never })])
    expectRangeError([
      result({
        rounds: rounds().map((round, index) => (index === 0 ? { ...round, ms: 1.5 } : round)),
      }),
    ])
  })

  it('壊れた形式、切れた形式、余分なデータをRangeErrorにする', () => {
    const bytes = pack([answer()])

    expect(() => unpack(new Uint8Array())).toThrow(RangeError)
    expect(() => unpack(bytes.slice(0, -1))).toThrow(RangeError)
    expect(() => unpack(new Uint8Array([0, 1, 1]))).toThrow(RangeError)
    expect(() => unpack(new Uint8Array([0x4b, 2, 1]))).toThrow(RangeError)
    expect(() => unpack(new Uint8Array([...bytes, 0]))).toThrow(RangeError)

    const unknownEntry = bytes.slice()
    unknownEntry[3] = 2
    expect(() => unpack(unknownEntry)).toThrow(RangeError)
  })
})
