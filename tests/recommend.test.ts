import { expect, it, vi } from 'vitest'
import { recommend } from '../src/recommend'
import type { Answer, Result } from '../src/records'
import { poems } from './fixture'

const match = (player: number, level = 40): Result => ({
  color: '青',
  level,
  automatic: true,
  player,
  cpu: 17 - player,
  won: player >= 9,
  rounds: poems
    .slice(0, 17)
    .map(({ id }) => ({ id, taken: id <= player, ms: id <= player ? 4000 : null, fault: false })),
})
const training = (count: number, fields: Partial<Answer> = {}): Answer[] =>
  poems
    .slice(0, count)
    .map(({ id }) => ({ id, color: '青', at: 10, correct: true, ms: 1800, hint: false, ...fields }))

it('初めての色はLv.1で、別の色の対戦や練習に左右されない', () => {
  expect(recommend(poems, [])).toBe(1)
  expect(recommend(poems, [{ ...match(17), color: '緑' }, ...training(10, { color: 'ピンク' })])).toBe(1)
})
it.each([
  [15, 45],
  [12, 43],
  [9, 41],
  [8, 40],
  [5, 37],
  [2, 35],
])('17枚のうち%i枚のとき次回はLv.%i', (score, level) => {
  expect(recommend(poems, [match(score)])).toBe(level)
})
it('決定戦の勝敗を反映し、1〜100の端で止まる', () => {
  expect(recommend(poems, [{ ...match(9), player: 8 }])).toBe(41)
  expect(recommend(poems, [{ ...match(8), cpu: 8 }])).toBe(40)
  expect(recommend(poems, [match(0, 1)])).toBe(1)
  expect(recommend(poems, [match(17, 100)])).toBe(100)
})
it('連敗や直近の負け越しで接戦でも難易度を下げ、連勝で上げる', () => {
  expect(recommend(poems, [match(8), match(8)])).toBeLessThan(40)
  expect(
    recommend(
      poems,
      [8, 9, 8, 9, 8].map((n) => match(n)),
    ),
  ).toBeLessThan(40)
  expect(
    recommend(
      poems,
      [9, 9, 9].map((n) => match(n)),
    ),
  ).toBeGreaterThan(41)
})
it('上の句での速い獲得と、何度もお手つきした場合を区別する', () => {
  const win = match(12)
  const loss = match(5)
  const fast = { ...win, rounds: win.rounds.map((r) => ({ ...r, ms: r.taken ? 800 : null })) }
  const faults = { ...loss, rounds: loss.rounds.map((r) => ({ ...r, fault: !r.taken })) }
  expect(recommend(poems, [fast])).toBeGreaterThan(recommend(poems, [win]))
  expect(recommend(poems, [faults])).toBeLessThan(recommend(poems, [loss]))
})
it('最後のおまかせ対戦以降の、速さとヒントなしの正解・反復を少しだけ加味する', () => {
  const last = match(8)
  expect(recommend(poems, [...training(3), ...training(3), last])).toBe(41)
  expect(recommend(poems, [...training(3), last, ...training(3)])).toBe(40)
  expect(recommend(poems, [...training(6), last])).toBe(41)
  expect(recommend(poems, [...training(6, { ms: 9000 }), last])).toBe(40)
  expect(recommend(poems, [...training(20, { hint: true }), last])).toBe(40)
  expect(recommend(poems, [...training(20, { correct: false }), last])).toBeLessThan(40)
  expect(recommend(poems, [...training(20), ...training(20), last])).toBe(43)
  expect(recommend(poems, [...training(20, { id: 1 }), last])).toBe(40)
  expect(recommend(poems, training(10))).toBe(2)
})
it('手動での挑戦は自動レベルを上書きせず、過去の対戦記録は初期値に使う', () => {
  const manual = { ...match(2, 100), automatic: false }
  expect(recommend(poems, [manual, match(9, 12)])).toBe(13)
  expect(recommend(poems, [manual])).toBe(1)
  const earlier = { ...match(14, 3), automatic: undefined }
  expect(recommend(poems, [earlier])).toBeGreaterThan(1)
  expect(recommend(poems, [{ ...earlier, player: 1, won: false, rounds: [] }])).toBe(1)
})

it('全札の直近2回答がそろえば、古い練習を再集計せず以前のおまかせ対戦を探す', () => {
  const read = vi.fn(() => 1)
  const old = {
    ...training(1, { correct: false })[0],
    get id() {
      return read()
    },
  }
  const answers = [...training(20), ...training(20), ...Array<Answer>(1000).fill(old)]
  expect(recommend(poems, [...answers, match(8)])).toBe(43)
  expect(read).toHaveBeenCalledTimes(0)
})

it('下の句を頼りに探している間は、低レベルでの急な上昇を避ける', () => {
  expect(recommend(poems, [match(15, 8), match(13, 7)])).toBe(9)
})
it('上の句で続けて圧勝したときは早く追いつき、接戦と大勝を交互に繰り返すときは控えめにする', () => {
  const fast = { ...match(16), rounds: match(16).rounds.map((r) => ({ ...r, ms: r.taken ? 1000 : null })) }
  expect(recommend(poems, [fast, fast])).toBe(65)
  const slow = { ...fast, rounds: fast.rounds.map((r) => ({ ...r, ms: r.taken ? 3300 : null })) }
  expect(recommend(poems, [slow, slow])).toBeLessThan(65)
  expect(recommend(poems, [slow, slow])).toBeGreaterThan(40)
  expect(recommend(poems, [fast, match(8)])).toBe(44)
})
