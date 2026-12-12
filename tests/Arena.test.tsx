import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Arena } from '../src/Arena'
import { poems, mockReader } from './fixture'

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(Math, 'random').mockReturnValue(0.999)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const tick = (amount: number) =>
  act(() => {
    vi.advanceTimersByTime(amount)
  })
function setup(cards = poems, level = 5) {
  const reader = mockReader()
  const done = vi.fn()
  const exit = vi.fn()
  render(
    <Arena
      cards={cards}
      level={level}
      reader={reader}
      done={done}
      exit={exit}
      muted={false}
      toggle={vi.fn()}
    />,
  )
  return { reader, done, exit }
}

it('暗記中は札を確認できる。中断と再開、退出ができる', () => {
  const { reader, exit } = setup()
  expect(screen.getAllByRole('button', { name: /のふだ/ })).toHaveLength(20)
  click('あのふだ')
  expect(screen.getByText('あのうた')).toBeTruthy()
  click('一時停止')
  tick(62000)
  expect(reader.play).not.toHaveBeenCalled()
  click('再開する')
  expect(reader.resume).toHaveBeenCalled()
  tick(60200)
  expect(reader.play).toHaveBeenCalledWith(1)
  click('一時停止')
  click('対戦をやめる')
  expect(exit).toHaveBeenCalledOnce()
})

it('タップ、お手つき、1回休み、相手の獲得が盤面に反映される', () => {
  const { reader } = setup()
  click('暗記を終える')
  reader.elapsed = 220
  tick(80)
  expect(screen.getByText('あ')).toBeTruthy()
  click('いのふだ')
  expect(screen.getByText(/お手つき/)).toBeTruthy()
  expect(reader.cue).toHaveBeenCalledWith('fault')
  reader.elapsed = 1400
  tick(80)
  expect(reader.cue).toHaveBeenCalledWith('cpu')
  click('次の歌へ')
  reader.elapsed = 400
  tick(80)
  expect(screen.getByText(/1回休み/)).toBeTruthy()
  expect(screen.getAllByRole('button', { name: /のふだ/ })).toHaveLength(19)
  reader.elapsed = 8000
  tick(50)
  expect(reader.play).toHaveBeenCalledWith(3)
})

it('17首の対戦を最後まで進め、結果を一度だけ渡す', () => {
  const { reader, done } = setup()
  click('暗記を終える')
  for (const card of poems.slice(0, 17)) {
    reader.elapsed = 250
    const button = screen.getByRole('button', { name: card.lower })
    fireEvent.pointerDown(button, { button: 0, isPrimary: true })
    expect(reader.cue).toHaveBeenCalledWith('player')
    click(card.id === 17 ? '結果を見る' : '次の歌へ')
  }
  expect(done).toHaveBeenCalledOnce()
  expect(done.mock.calls[0][0]).toMatchObject({ player: 17, cpu: 0, won: true, level: 5, color: '青' })
})

it('両者のお手つきで17首目が同点になると、決定戦の1枚を得点に足さずに勝者を記録する', () => {
  const cards = poems.map((card, index) => {
    if (index === 16) return { ...card, key: 'ちあ' }
    if (index === 17) return { ...card, key: 'ちい' }
    return card
  })
  const { reader, done } = setup(cards, 3)
  click('暗記を終える')
  for (let index = 0; index < 16; index++) {
    reader.elapsed = index % 2 ? 6600 : 200
    click(cards[index].lower)
    if (index === 15) vi.mocked(Math.random).mockReturnValue(0)
    click('次の歌へ')
  }
  reader.elapsed = 200
  click(cards[17].lower)
  reader.elapsed = 7200
  tick(40)
  expect(screen.getByText('時間切れ')).toBeTruthy()
  expect(screen.getByText('場 2枚')).toBeTruthy()
  click('次の歌へ')
  expect(screen.getByText('同点決定戦')).toBeTruthy()
  expect(done).not.toHaveBeenCalled()
  reader.elapsed = 200
  click(cards[17].lower)
  click('結果を見る')
  expect(done).toHaveBeenCalledOnce()
  expect(done.mock.calls[0][0]).toMatchObject({ won: true, player: 7, cpu: 7 })
  expect(done.mock.calls[0][0].rounds).toHaveLength(17)
})

it('他のタブを開くと自動で中断する', () => {
  const { reader } = setup()
  click('暗記を終える')
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  fireEvent(document, new Event('visibilitychange'))
  expect(reader.pause).toHaveBeenCalledOnce()
  expect(screen.getByRole('dialog')).toBeTruthy()
})
