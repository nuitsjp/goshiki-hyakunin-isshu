import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Practice, Results } from '../src/Study'
import { poems, mockReader } from './fixture'

afterEach(cleanup)
afterEach(() => vi.restoreAllMocks())
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

it('苦手な札に絞っても四択を保ち、まちがえた札だけを再練習できる', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.999)
  const reader = mockReader()
  const exit = vi.fn()
  render(<Practice cards={poems} ids={[1, 2]} exit={exit} reader={reader} muted toggle={vi.fn()} />)
  expect(await screen.findAllByRole('button', { name: /のふだ/ })).toHaveLength(4)
  expect(reader.load).toHaveBeenCalledWith(1, 2)
  expect(reader.play).toHaveBeenCalledOnce()
  click('もう一度聞く')
  expect(reader.play).toHaveBeenCalledTimes(2)
  click('ヒント')
  expect(screen.getByText('あのうた')).toBeTruthy()
  click('いのふだ')
  expect(screen.getByText(/おしい/)).toBeTruthy()
  click('次の歌へ')
  await screen.findByText('2 / 2 首目')
  click('いのふだ')
  expect(screen.getByText(/正解/)).toBeTruthy()
  click('結果を見る')
  expect(screen.getByText('1 / 2')).toBeTruthy()
  expect(reader.stop).toHaveBeenCalledTimes(2)
  click('まちがえた札を練習')
  await screen.findByText('1 / 1 首目')
  click('あのふだ')
  click('結果を見る')
  expect(screen.getByText('1 / 1')).toBeTruthy()
  click('もう一度練習')
  click('練習をやめる')
  expect(exit).toHaveBeenCalledOnce()
})

it('全20枚から練習を始める', async () => {
  render(<Practice cards={poems} exit={vi.fn()} reader={mockReader()} muted={false} toggle={vi.fn()} />)
  expect(await screen.findByText('1 / 20 首目')).toBeTruthy()
})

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
  const props = { result, cards: poems, repeat, home, study }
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
