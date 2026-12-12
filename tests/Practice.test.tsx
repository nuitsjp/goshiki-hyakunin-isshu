import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Practice } from '../src/Practice'
import { mockReader, poems } from './fixture'

afterEach(cleanup)
afterEach(() => vi.restoreAllMocks())
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

it('苦手な札に絞った練習で間違えた札だけをもう一度練習できる', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.999)
  const reader = mockReader()
  const exit = vi.fn()
  const onAnswer = vi.fn()
  const battle = vi.fn()
  render(
    <Practice
      cards={poems}
      ids={[1, 2]}
      exit={exit}
      reader={reader}
      muted
      toggle={vi.fn()}
      onAnswer={onAnswer}
      battle={battle}
    />,
  )
  expect(await screen.findAllByRole('button', { name: /のふだ/ })).toHaveLength(4)
  expect(reader.load).toHaveBeenCalledWith(1, 2)
  expect(reader.play).toHaveBeenCalledOnce()
  click('もう一度聞く')
  expect(reader.play).toHaveBeenCalledTimes(2)
  click('ヒント')
  expect(screen.getByText('あのうた')).toBeTruthy()
  click('いのふだ')
  expect(screen.getByText(/おしい/)).toBeTruthy()
  expect(onAnswer).toHaveBeenCalledOnce()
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

it('全20枚の練習を開始できる', async () => {
  render(
    <Practice
      cards={poems}
      exit={vi.fn()}
      reader={mockReader()}
      muted={false}
      toggle={vi.fn()}
      onAnswer={vi.fn()}
      battle={vi.fn()}
    />,
  )
  expect(await screen.findByText('1 / 20 首目')).toBeTruthy()
})

it('回答時に一度だけ回答記録を即時通知し、ヒント利用を記録する', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.999)
  vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)
  const reader = mockReader()
  reader.play.mockImplementation(() => {
    reader.elapsed = 0
  })
  const onAnswer = vi.fn()
  render(
    <Practice
      cards={poems}
      ids={[1]}
      exit={vi.fn()}
      reader={reader}
      muted={false}
      toggle={vi.fn()}
      onAnswer={onAnswer}
      battle={vi.fn()}
    />,
  )
  await screen.findByText('1 / 1 首目')
  reader.elapsed = 1234.6
  click('ヒント')
  click('ヒント')
  click('もう一度聞く')
  reader.elapsed = 10.4
  click('あのふだ')
  expect(onAnswer).toHaveBeenCalledTimes(1)
  expect(onAnswer).toHaveBeenCalledWith({
    color: '青',
    id: expect.any(Number),
    correct: expect.any(Boolean),
    ms: 1245,
    hint: true,
    at: 1_700_000_000_000,
  })
  click('結果を見る')
  click('この色で対戦')
})

it('練習終了画面に対戦ボタンと表示用スロットを表示する', async () => {
  const battle = vi.fn()
  render(
    <Practice
      cards={poems}
      ids={[]}
      exit={vi.fn()}
      reader={mockReader()}
      muted={false}
      toggle={vi.fn()}
      onAnswer={vi.fn()}
      battle={battle}
    >
      <p>今日のミッション</p>
    </Practice>,
  )
  expect(screen.getByText('今日のミッション')).toBeTruthy()
  click('この色で対戦')
  expect(battle).toHaveBeenCalledOnce()
})
