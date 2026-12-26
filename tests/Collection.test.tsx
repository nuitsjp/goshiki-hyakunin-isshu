import { act, renderHook, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import { Collection, Missions, useDaily } from '../src/Collection'
import { book } from '../src/progress'
import { catalog } from '../src/catalog'
import timings from '../src/data/timing.json'
import type { Answer, Result } from '../src/records'

const poems = catalog(timings)
const match: Result = {
  color: '青',
  level: 5,
  player: 1,
  cpu: 2,
  won: false,
  rounds: [{ id: 1, taken: true, fault: false, ms: 800 }],
}
const answer: Answer = { color: '青', id: 2, at: 2000, hint: false, ms: 2200, correct: true }
afterEach(cleanup)

it('全100首の習得数と色ごとの札の星、王冠、復習印を見せ、選んだ1枚で練習できる', () => {
  const study = vi.fn()
  const change = vi.fn()
  render(
    <Collection
      color="青"
      choose={change}
      study={study}
      marks={book(poems, [{ ...answer, id: 1, correct: false }, answer, answer, match, match, match])}
    />,
  )
  expect(screen.getByRole('heading', { name: 'わたしの百首図鑑' })).toBeTruthy()
  expect(screen.getByLabelText('覚えた札 2枚 / 100枚')).toBeTruthy()
  expect(screen.getAllByRole('button', { name: /^「.+」を練習/ })).toHaveLength(20)
  const first = screen.getByRole('button', { name: '「あさ」を練習' })
  expect(within(first).getByText('復習')).toBeTruthy()
  expect(within(first).getByLabelText('王冠')).toBeTruthy()
  expect(first.textContent).toContain(poems[0].lower)
  expect(screen.getByLabelText('星2つ')).toBeTruthy()
  fireEvent.click(first)
  expect(study).toHaveBeenCalledWith([1])
  fireEvent.click(screen.getByRole('button', { name: 'ピンク 0枚 / 20枚' }))
  expect(change).toHaveBeenCalledWith('ピンク')
  fireEvent.click(screen.getByRole('button', { name: /復習の札を練習/ }))
  expect(study).toHaveBeenLastCalledWith([1])
})
it('その日のミッションに3枚練習から挑戦でき、達成時にはお祝いする', () => {
  const study = vi.fn()
  const tasks = [
    { label: '青の札で1回対戦しよう', done: true },
    { label: '練習で「あさ」に正解しよう', practice: true, done: false },
    { label: '上の句で3枚取ろう', done: false },
  ]
  const first = { tasks, quick: [1, 2, 3] }
  const view = render(<Missions plan={first} study={study} />)
  fireEvent.click(screen.getByText('今日のミッション'))
  expect(screen.getByText('1 / 3')).toBeTruthy()
  expect(screen.getByText(tasks[1].label)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '3枚だけ練習' }))
  expect(study).toHaveBeenCalledWith(first.quick)
  const battle = vi.fn()
  view.rerender(
    <Missions
      plan={{ ...first, tasks: tasks.map((task, i) => ({ ...task, done: i > 0 })) }}
      study={study}
      battle={battle}
    />,
  )
  expect(screen.queryByRole('button', { name: '3枚だけ練習' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'この色で対戦' }))
  expect(battle).toHaveBeenCalledOnce()
  view.rerender(<Missions plan={{ ...first, tasks: tasks.map((task) => ({ ...task, done: true })) }} />)
  expect(screen.getByText('ぜんぶ達成！')).toBeTruthy()
  expect(screen.queryByRole('button', { name: '3枚だけ練習' })).toBeNull()
})

it('図鑑で復習の印の意味と消し方を案内し、札の説明からも復習・達成状況と歌を読める', () => {
  const props = { color: '青' as const, choose: vi.fn(), study: vi.fn() }
  const missed = { ...answer, id: 1, correct: false }
  const view = render(<Collection {...props} marks={book(poems, [missed, match, match, match, answer])} />)
  const guidance = /取り逃した札.*まちがえた札.*対戦で取る.*ヒントなしで正解/
  expect(screen.queryByText(guidance)).toBeTruthy()
  const card = (index: number, status: string) => {
    const { key, upper, lower } = poems[index]
    return screen.queryByRole('button', {
      name: `「${key}」を練習`,
      description: `${status} ${upper} ${lower}`,
    })
  }
  expect(card(0, '復習 王冠')).toBeTruthy()
  expect(card(1, '星1つ')).toBeTruthy()
  view.rerender(<Collection {...props} marks={book(poems, [match, missed, match, match, match, answer])} />)
  expect(screen.queryByText(guidance)).toBeNull()
  expect(card(0, '王冠')).toBeTruthy()
})

it('開いたまま午前0時を迎えた場合も、翌朝タブに戻った場合も目標を更新する', () => {
  vi.useFakeTimers()
  try {
    const start = new Date(Date.UTC(2026, 11, 12, 14, 59, 59))
    vi.setSystemTime(start)
    const { result, unmount } = renderHook(() =>
      useDaily(poems.slice(0, 20), [{ ...match, at: start.getTime() }]),
    )
    expect(result.current.tasks[0].done).toBe(true)
    act(() => vi.advanceTimersByTime(1001))
    expect(result.current.tasks[0].done).toBe(false)
    const prior = result.current.tasks[1].label
    vi.setSystemTime(new Date(2026, 11, 14, 8))
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    expect(result.current.tasks[1].label).not.toBe(prior)
    unmount()
  } finally {
    vi.useRealTimers()
  }
})

it('音量などが変わっても、色と履歴が同じならミッションを再計算しない', () => {
  const cards = poems.slice(0, 20)
  const history = [match]
  const { result, rerender } = renderHook((entries) => useDaily(cards, entries), { initialProps: history })
  const initial = result.current
  rerender(history)
  expect(result.current).toBe(initial)
  rerender([{ ...match, at: Date.now() }])
  expect(result.current.tasks[0].done).toBe(true)
})

it('図鑑で色を切り替えるだけなら、すべての試合を集計し直さない', () => {
  const read = vi.fn(() => match.rounds)
  const history = [
    {
      ...match,
      get rounds() {
        return read()
      },
    },
  ]
  const props = { marks: book(poems, history), choose: vi.fn(), study: vi.fn() }
  const view = render(<Collection {...props} color="青" />)
  expect(read).toHaveBeenCalledOnce()
  view.rerender(<Collection {...props} color="緑" />)
  expect(read).toHaveBeenCalledOnce()
})
