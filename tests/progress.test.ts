import { expect, it, vi } from 'vitest'
import { book, daily, highlights, reviewIds, stats } from '../src/progress'
import type { Round } from '../src/game'
import type { Answer, Result } from '../src/records'
import { poems } from './fixture'
const JST = 9 * 60 * 60 * 1000
const jst = (year: number, month: number, date: number, hour = 0, minute = 0, second = 0) =>
  Date.UTC(year, month, date, hour, minute, second) - JST
const now = jst(2026, 11, 12, 22)
const yesterday = jst(2026, 11, 11, 23, 59, 59)
const answer = (id: number, overrides: Partial<Answer> = {}): Answer => ({
  color: '青',
  id,
  at: now,
  correct: true,
  hint: false,
  ms: 800,
  ...overrides,
})
const hit = (id: number, ms = 700): Round => ({ id, taken: true, ms, fault: false })
const miss = (id: number, fault = false): Round => ({ id, taken: false, ms: null, fault })
const game = (...rounds: Round[]): Result => ({
  rounds,
  color: '青',
  player: rounds.filter((r) => r.taken).length,
  cpu: 2,
  won: false,
  level: 2,
  at: now,
})

it('ヒント付きの正解は星ひとつで、続けて自力で正解すると星ふたつ', () => {
  const hint = answer(1, { hint: true })
  expect(book(poems, [])[0]).toMatchObject({ stars: 0, crown: false, review: false })
  expect(book(poems, [answer(1), hint, answer(1)])[0].stars).toBe(1)
  expect(book(poems, [answer(1), answer(1), hint])[0].stars).toBe(2)
  expect(book(poems, [game(hit(1, 3500))])[0].stars).toBe(1)
})
it('決定戦も含めて上の句で星3つ、決まり字から1.5秒以内の獲得を3戦続けて王冠。復習でも失わない', () => {
  const early = game(hit(1, 3200))
  const fast = game(hit(1, 1700))
  const tie = { ...game(), decider: hit(1) }
  expect(book(poems, [fast, fast, early])[0]).toMatchObject({ stars: 3, crown: false })
  expect(book(poems, [fast, game(miss(1)), fast, tie])[0].crown).toBe(false)
  const history = [answer(1, { correct: false }), fast, fast, tie]
  expect(book(poems, history)[0]).toMatchObject({ stars: 3, crown: true, review: true })
  expect(book(poems, [answer(1, { hint: true }), ...history])[0].review).toBe(true)
  expect(book(poems, [answer(1), ...history])[0]).toMatchObject({ stars: 3, crown: true, review: false })
})
it('苦手な札は連続の取り逃しとお手つきを優先し、1回休みと別の色を除く', () => {
  const old = game(miss(1), miss(2), miss(3), miss(6))
  const current = game(hit(1), miss(2), miss(3, true), miss(4), { ...miss(5), skipped: true })
  const marks = book(poems, [current, old, answer(75, { correct: false, color: '緑' })])
  expect(reviewIds(marks)).toEqual([3, 2, 4, 6])
  expect(marks[4].review).toBe(false)
})
it('本戦の成績に決定戦は足さない。初めて取れた札・上の句で取れた札・克服を実績から選ぶ', () => {
  const old = game(miss(1, true), hit(2, 4600), miss(3, true))
  const match = { ...game(hit(1, 4000), hit(2), hit(4)), decider: hit(3) }
  expect(stats(poems, match)).toEqual({ early: 2, faults: 0, taken: 3, average: 1800 })
  const notes = highlights(poems, match, [old])
  expect(notes).toContainEqual({ title: '初めて上の句で取れたよ！', card: poems[1] })
  expect(notes).toContainEqual({ title: '初めて取れたよ！', card: poems[0] })
  expect(notes).toContainEqual({ title: '苦手な札を取れたよ！', card: poems[0] })
  expect(notes.map((n) => n.title)).toContain('自己ベスト！ 3枚取れたよ')
  expect(notes.map((n) => n.title)).toContain('お手つきが2回減ったよ')
  expect(highlights(poems, match, [match])).toEqual([])
  expect(highlights(poems, game(), [])).toEqual([])
  expect(stats(poems, game()).average).toBeNull()
})
it('初めての色は、3枚の練習と1試合で全部できる。目標は日付が変わるまで同じ', () => {
  const first = daily(poems, [], now)
  expect(first.tasks.map((t) => t.done)).toEqual([false, false, false])
  expect(first.quick).toHaveLength(3)
  expect(new Set(first.quick).size).toBe(3)
  const history = [game(), ...first.quick.map((id) => answer(id))]
  const after = daily(poems, history, now)
  expect(after.tasks.map((t) => t.label)).toEqual(first.tasks.map((t) => t.label))
  expect(after.tasks.map((t) => t.done)).toEqual([true, true, true])
  const tomorrow = daily(poems, history, jst(2026, 11, 13))
  expect(tomorrow.tasks.map((t) => t.done)).toEqual([false, false, false])
  expect(daily(poems, [game(), answer(1), answer(1), answer(1)], now).tasks[2].done).toBe(false)
})
it('前日の苦手な札と実力に合わせて目標を決め、練習から取り組める', () => {
  const prior = { ...game(miss(12), hit(2), hit(3), hit(8)), at: yesterday }
  const other = { ...game(hit(61)), color: '緑' }
  const plan = daily(poems, [other, prior], now)
  expect(plan.quick[0]).toBe(12)
  expect(plan.tasks[1].label).toContain(poems[11].key)
  expect(plan.tasks[2].label).toContain('上の句')
  expect(plan.tasks.every((t) => !t.done)).toBe(true)
  const ready = daily(poems, [game(hit(2), hit(3), hit(4), hit(1)), answer(12), prior], now)
  expect(ready.tasks.every((t) => t.done)).toBe(true)
  expect(daily(poems, [{ ...prior, at: undefined }], now).tasks[0].done).toBe(false)
})

it('全札を上の句で獲得した翌日も、1枚の取り逃しで達成不能な目標にしない', () => {
  const prior = { ...game(...poems.slice(0, 17).map((p) => hit(p.id))), at: yesterday }
  const plan = daily(poems, [prior], now)
  expect(plan.tasks[2].label).toContain('12枚')
})

it('3枚の課題では、ヒントで正解した復習の札をいったん外して別の札を練習できる', () => {
  const prior = { ...game(miss(1), miss(2), miss(3)), at: yesterday }
  const hints = [answer(1, { hint: true }), answer(2, { hint: true })]
  const plan = daily(poems, [...hints, prior], now)
  expect(plan.tasks[2].done).toBe(false)
  expect(plan.quick).toHaveLength(3)
  expect(plan.quick[0]).toBe(3)
  expect(plan.quick).not.toContain(1)
  expect(plan.quick).not.toContain(2)
  const complete = daily(poems, [answer(3), ...hints, prior], now)
  expect(complete.tasks[2].done).toBe(true)
  expect(complete.quick.slice(0, 2)).toEqual([1, 2])
})

it('日本時間の午前0時で今日のミッションを切り替え、日付と達成状態を更新する', () => {
  const before = jst(2026, 11, 12, 23, 59, 59)
  const after = jst(2026, 11, 13)
  const history = [{ ...game(), at: before }]
  const beforePlan = daily(poems, history, before)
  const afterPlan = daily(poems, history, after)

  expect(beforePlan.tasks[0].done).toBe(true)
  expect(afterPlan.tasks[0].done).toBe(false)
  expect(afterPlan.tasks[1].label).not.toBe(beforePlan.tasks[1].label)
})

it('ミッションと成長の集計では、前後を比べるために古い試合の札を二度読み直さない', () => {
  const read = vi.fn(() => [miss(2)])
  const old = {
    ...game(),
    at: yesterday - 1000,
    get rounds() {
      return read()
    },
  }
  const latest = { ...game(hit(1)), at: yesterday }
  const history = [latest, latest, latest, ...Array<Result>(1000).fill(old)]
  const current = game(hit(2))
  const plan = daily(poems, [current, ...history], now)
  expect(plan.tasks[1].label).toContain(poems[1].key)
  expect(plan.tasks[2].done).toBe(true)
  expect.soft(read).toHaveBeenCalledTimes(1000)
  read.mockClear()
  expect(highlights(poems, current, history)).toContainEqual({
    title: '苦手な札を取れたよ！',
    card: poems[1],
  })
  expect(read).toHaveBeenCalledTimes(1000)
})
