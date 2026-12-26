import { it, expect } from 'vitest'
import { catalog } from '../src/catalog'
import timings from '../src/data/timing.json'
import { pack, unpack } from '../src/packed'
import { battles, practiceSummary, type Result, type Answer } from '../src/records'
import { book, daily } from '../src/progress'
import { recommend } from '../src/recommend'
import { advance, decide, timeoutAt, createGame } from '../src/game'
import { rivals, stoppedAt, teacher, targetGroup, route, visited, newWins } from '../src/outings'
const all = catalog(timings)
const cards = all.slice(0, 20)
const at = Date.UTC(2026, 11, 11, 16)
const day = 86400000
const rounds = cards
  .slice(0, 17)
  .reverse()
  .map(({ id }, i) => ({ id, taken: i !== 1, fault: false, ms: i === 1 ? null : 600 + i }))
const match: Result = { rounds, level: 18, color: '青', won: true, at, player: 16, cpu: 1, automatic: true }
const a: Answer = { id: 1, color: '青', correct: true, hint: false, ms: 1100, at }
it('遊びの種類を保存しても通常の勝敗・レベルを変えない', () => {
  const specials: Result[] = [
    { ...match, special: 'pair' },
    { ...match, special: 'echo' },
  ]
  const games: Answer[] = (['teach', 'listen', 'flick', 'trip'] as const).map((play, i) => ({
    ...a,
    id: i + 1,
    play,
  }))
  const entries = [...specials, ...games, a, match]
  expect(unpack(pack(entries))).toStrictEqual(entries)
  expect(battles(entries)).toEqual([match])
  expect(recommend(cards, entries)).toBe(recommend(cards, [a, match]))
  expect(book(cards, specials).every((m) => m.stars === 0)).toBe(true)
  expect(daily(cards, specials, at).tasks[0].done).toBe(false)
  expect(practiceSummary(games, '青').count).toBe(4)
  const corrupt = pack([a])
  corrupt[5] = 255
  expect(() => unpack(corrupt)).toThrow()
})
it('日本時間で過去の同じ色の実在する試合を選び、特別対戦を除く', () => {
  const old = { ...match, at: at - 7 * day, player: 8 }
  const yesterday = { ...match, at: at - day, player: 14 }
  const entries: Result[] = [{ ...match, special: 'echo' }, { ...match, color: '黄' }, match, yesterday, old]
  const options = rivals(entries, '青', at)
  expect(options.map((o) => o.game)).toEqual([yesterday, old, old, match])
  expect(rivals([{ ...match, at: undefined }], '青', at).every((o) => !o.game)).toBe(true)
  expect(rivals([old, yesterday], '青', at)[3].game).toBe(yesterday)
})
it('過去の読み順・速度を再現し、過去の未獲得札は待ち、17首で同点でも終了する', () => {
  let g = createGame(cards, 18, Math.random, rounds)
  expect(g.remaining.map((c) => c.id).slice(0, 17)).toEqual(rounds.map((r) => r.id))
  expect(decide(g, 601, g.remaining[0].id).taken).toBe('cpu')
  expect(decide(g, 600, g.remaining[0].id).taken).toBe('player')
  g = advance(g)
  expect(decide(g, timeoutAt(g) + 1).taken).toBe(null)
  expect(decide(g, 2000, rounds[1].id).taken).toBe('player')
  for (let i = 1; i < 17; i++) g = advance(g)
  expect(g.winner).toBe('draw')
  expect(
    newWins(
      cards,
      rounds.map((r) => ({ ...r, taken: true, ms: 100 })),
      rounds,
    ),
  ).toBe(1)
})
it('早く止めても決まり字より短い記録にはせず、同じ音の候補で出題する', () => {
  expect(stoppedAt(cards[0], 0)).toBe(2)
  expect(stoppedAt(cards[0], cards[0].timing.ends[3])).toBe(4)
  for (let i = 0; i < 100; i += 20) {
    const color = all.slice(i, i + 20)
    const eligible = color.filter((c) =>
      color.some((other) => other.id !== c.id && other.key[0] === c.key[0]),
    )
    const pool = targetGroup(color)
    expect(new Set(pool)).toEqual(new Set(eligible))
    expect(pool.length).toBeGreaterThanOrEqual(3)
  }
  expect(targetGroup([cards[0], cards[5]])).toEqual([])
})
it('教えた札と翌日の復習、旅の到達を記録する', () => {
  const taught: Answer = { ...a, play: 'teach' }
  expect(teacher([a, { ...taught, correct: false }], at).learned.size).toBe(0)
  expect(teacher([taught, taught], at).review).toEqual([])
  expect(teacher([taught, taught], at + day).review).toEqual([1])
  expect(teacher([{ ...taught, at: at + day }, taught], at + day).review).toEqual([])
  expect(route.length).toBeGreaterThanOrEqual(10)
  const stamp: Answer = { ...a, id: route[0].id, play: 'trip' }
  expect([...visited([{ ...stamp, correct: false }, a])]).toEqual([])
  expect([...visited([stamp, stamp])]).toEqual([stamp.id])
})

it('昨日の開始時刻を含み、同点の自己ベストでは新しい方を選び、履歴を一度だけ走査する', () => {
  const midnight = Date.UTC(2026, 11, 10, 15)
  const yesterday = { ...match, at: midnight }
  let reads = 0
  const old = {
    ...match,
    get at() {
      reads++
      return midnight - 1
    },
  }
  const records = rivals([match, yesterday, old], '青', at)
  expect(reads).toBe(1)
  expect(records.map((r) => r.game)).toEqual([yesterday, undefined, old, match])
})
