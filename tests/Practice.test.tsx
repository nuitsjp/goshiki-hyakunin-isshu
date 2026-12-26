import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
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

it('20枚練習で次の歌に進む間は残り札の本文を読み直さず、読み込み中の回答を受け付けない', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.999)
  const reader = mockReader()
  const answer = vi.fn()
  const lower = vi.fn(() => poems[6].lower)
  const cards = [...poems]
  cards[6] = {
    ...poems[6],
    get lower() {
      return lower()
    },
  }
  render(
    <Practice
      cards={cards}
      exit={vi.fn()}
      reader={reader}
      muted={false}
      toggle={vi.fn()}
      onAnswer={answer}
      battle={vi.fn()}
    />,
  )
  await screen.findByText('1 / 20 首目')
  let ready!: () => void
  reader.load.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      ready = resolve
    }),
  )
  lower.mockClear()
  click('あのふだ')
  const second = screen.getByRole('button', { name: 'いのふだ' })
  expect(second.matches(':disabled')).toBe(true)
  fireEvent.pointerDown(second, { button: 0, isPrimary: true })
  expect(answer).toHaveBeenCalledOnce()
  await act(async () => ready())
  expect(lower).not.toHaveBeenCalled()
  click('いのふだ')
  expect(answer).toHaveBeenLastCalledWith(expect.objectContaining({ id: 2, correct: true }))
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

it('タブを離れたら練習の読み上げと計測を一時停止し、同じ位置から再開する', async () => {
  const reader = mockReader()
  const onAnswer = vi.fn()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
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
  reader.elapsed = 400
  click('もう一度聞く')
  hidden.mockReturnValue(true)
  fireEvent(document, new Event('visibilitychange'))
  expect(reader.pause).toHaveBeenCalledOnce()
  hidden.mockReturnValue(false)
  fireEvent(document, new Event('visibilitychange'))
  const card = screen.getByRole('button', { name: 'あのふだ' })
  expect((card as HTMLButtonElement).disabled).toBe(true)
  fireEvent.pointerDown(card, { button: 0, isPrimary: true })
  expect(onAnswer).not.toHaveBeenCalled()
  expect(reader.resume).not.toHaveBeenCalled()
  click('再開する')
  expect(reader.resume).toHaveBeenCalledOnce()
  expect(reader.play).toHaveBeenCalledTimes(2)
  reader.elapsed = 220
  click('あのふだ')
  expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ ms: 620, correct: true }))
})

it('画面を離れたまま練習の準備が完了しても、再生せずに終了できる', async () => {
  const reader = mockReader()
  const exit = vi.fn()
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  await act(async () => {
    render(
      <Practice
        cards={poems}
        ids={[1]}
        exit={exit}
        reader={reader}
        muted={false}
        toggle={vi.fn()}
        onAnswer={vi.fn()}
        battle={vi.fn()}
      />,
    )
  })
  expect(reader.play).not.toHaveBeenCalled()
  click('ホームに戻る')
  expect(exit).toHaveBeenCalledOnce()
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
