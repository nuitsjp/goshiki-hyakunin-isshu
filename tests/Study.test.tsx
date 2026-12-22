import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Results } from '../src/Study'
import { poems } from './fixture'

afterEach(cleanup)
afterEach(() => vi.restoreAllMocks())
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

it('取った速さと取り負けた札を試合後に振り返れる', () => {
  const repeat = vi.fn(),
    home = vi.fn(),
    study = vi.fn()
  const result = {
    color: '青',
    level: 2,
    won: true,
    player: 9,
    cpu: 8,
    rounds: [
      { id: 1, taken: true, ms: 530, fault: false },
      { id: 2, taken: false, ms: null, fault: true },
    ],
  }
  const props = { result, cards: poems, repeat, home, study, history: [], nextLevel: 3 }
  const scene = render(<Results {...props} />)
  expect(screen.getByText(/あなたの勝ち/)).toBeTruthy()
  expect(screen.getByText('0.53秒')).toBeTruthy()
  expect(screen.getByText('いのふだ')).toBeTruthy()
  click('取れなかった札を練習')
  expect(study).toHaveBeenCalledWith([2])
  click('もう一度対戦')
  expect(repeat).toHaveBeenCalledOnce()
  click('ホームに戻る')
  expect(home).toHaveBeenCalledOnce()
  scene.rerender(<Results {...props} result={{ ...result, won: false, rounds: [] }} />)
  expect(screen.getByText('—')).toBeTruthy()
  expect(screen.queryByText('取れなかった札を練習')).toBeNull()
})

it('惜敗したときも、上の句の初獲得や前回より増えた枚数、短い復習を提示する', () => {
  const study = vi.fn()
  const previous = {
    color: '青',
    level: 30,
    won: false,
    player: 7,
    cpu: 10,
    rounds: [{ id: 1, taken: true, ms: 4100, fault: false }],
  }
  const result = {
    ...previous,
    player: 8,
    cpu: 9,
    automatic: true,
    rounds: poems
      .slice(0, 17)
      .map(({ id }) => ({ id, taken: id <= 8, fault: id === 9, ms: id <= 8 ? 1800 : null })),
  }
  const props = {
    result,
    cards: poems,
    repeat: vi.fn(),
    home: vi.fn(),
    study,
    history: [previous],
    nextLevel: 30,
  }
  const view = render(<Results {...props} />)
  expect(screen.getByText('おしい！ あと1枚！')).toBeTruthy()
  expect(screen.getByText('初めて上の句で取れたよ！')).toBeTruthy()
  expect(screen.getByText('前回 0枚')).toBeTruthy()
  expect(screen.getByText('あのうた')).toBeTruthy()
  click('3枚だけ復習')
  expect(study).toHaveBeenCalledWith([9, 10, 11])
  click('取れなかった札を練習')
  expect(study.mock.lastCall?.[0]).toHaveLength(9)
  view.rerender(<Results {...props} result={{ ...result, player: 8, cpu: 8, won: true }} nextLevel={31} />)
  expect(screen.getByText('同点決定戦で決着')).toBeTruthy()
  expect(screen.getByText(/次は Lv.31/)).toBeTruthy()
})
it('初戦で1枚も取れなかったときは次の目標を示し、1回休みの札は復習に含めない', () => {
  const result = {
    color: '青',
    level: 10,
    won: false,
    player: 0,
    cpu: 15,
    automatic: true,
    rounds: [
      { id: 1, taken: false, ms: null, fault: true },
      { id: 2, taken: false, ms: null, fault: false, skipped: true },
    ],
  }
  const study = vi.fn()
  render(
    <Results
      result={result}
      cards={poems}
      repeat={vi.fn()}
      home={vi.fn()}
      study={study}
      history={[]}
      nextLevel={5}
    />,
  )
  expect(screen.getByText('次はこの札をねらおう！')).toBeTruthy()
  expect(screen.getByText(/次は Lv.5/)).toBeTruthy()
  click('取れなかった札を練習')
  expect(study).toHaveBeenCalledWith([1])
})

it('以前に間違えた札でも、同点決定戦で1回休みなら今回の取り逃しに含めない', () => {
  const result = {
    color: '青',
    level: 1,
    won: false,
    player: 0,
    cpu: 0,
    rounds: [{ id: 1, taken: false, ms: null, fault: true }],
    decider: { id: 2, taken: false, ms: null, fault: false, skipped: true },
  }
  const study = vi.fn()
  render(
    <Results
      result={result}
      cards={poems}
      repeat={vi.fn()}
      home={vi.fn()}
      study={study}
      history={[{ color: '青', id: 2, correct: false, hint: false, ms: 1000, at: 1 }]}
      nextLevel={1}
    />,
  )
  click('取れなかった札を練習')
  expect(study).toHaveBeenCalledWith([1])
})
