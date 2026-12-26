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
const next = (name = '次の歌へ') =>
  act(async () => {
    click(name)
  })
const tick = (amount: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(amount)
  })
async function setup(cards = poems, level = 100, reader = mockReader()) {
  const done = vi.fn()
  const exit = vi.fn()
  await act(async () => {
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
  })
  return { reader, done, exit }
}

it('暗記中は札を確認できる。中断と再開、退出ができる', async () => {
  const { reader, exit } = await setup()
  expect(screen.getAllByRole('button', { name: /のふだ/ })).toHaveLength(20)
  click('あのふだ')
  expect(screen.getByText('あのうた')).toBeTruthy()
  click('一時停止')
  await tick(62000)
  expect(reader.play).not.toHaveBeenCalled()
  click('再開する')
  expect(reader.resume).toHaveBeenCalled()
  await tick(60200)
  expect(reader.load).toHaveBeenCalledWith(1, 2)
  expect(reader.play).toHaveBeenCalledOnce()
  click('一時停止')
  click('対戦をやめる')
  expect(exit).toHaveBeenCalledOnce()
})

it('タップ、お手つき、1回休み、相手の獲得が盤面に反映される', async () => {
  const { reader } = await setup()
  click('暗記を終える')
  reader.elapsed = 220
  await tick(80)
  expect(screen.getByText('あ')).toBeTruthy()
  click('いのふだ')
  expect(screen.getByText(/お手つき/)).toBeTruthy()
  expect(reader.cue).toHaveBeenCalledWith('fault')
  reader.elapsed = 1400
  await tick(80)
  expect(reader.cue).toHaveBeenCalledWith('cpu')
  await next()
  reader.elapsed = 400
  await tick(80)
  expect(screen.getByText(/1回休み/)).toBeTruthy()
  expect(screen.getAllByRole('button', { name: /のふだ/ })).toHaveLength(19)
  reader.elapsed = 8000
  await tick(50)
  expect(reader.load).toHaveBeenLastCalledWith(3, 4)
  expect(reader.play).toHaveBeenCalledTimes(3)
})

it('暗記の秒数や字幕だけが変わる間は取り札を描画し直さず、入力は最新の状態で判定する', async () => {
  const id = vi.fn(() => poems[2].id)
  const cards = [...poems]
  cards[2] = {
    ...poems[2],
    get id() {
      return id()
    },
  }
  const { reader } = await setup(cards)
  id.mockClear()
  await tick(1000)
  expect(screen.getByText('59秒')).toBeTruthy()
  expect(id).not.toHaveBeenCalled()
  click('暗記を終える')
  id.mockClear()
  reader.elapsed = 220
  await tick(40)
  expect(screen.getByText('あ')).toBeTruthy()
  reader.elapsed = 440
  await tick(40)
  expect(screen.getByText('あの')).toBeTruthy()
  expect(id).not.toHaveBeenCalled()
  click('あのふだ')
  await next()
  click('いのふだ')
  expect(screen.getByText('あなたが取りました')).toBeTruthy()
})

it('札を取ると盤面全体で入力を止め、変わらない札の本文は読み直さない', async () => {
  const lower = vi.fn(() => poems[5].lower)
  const cards = [...poems]
  cards[5] = {
    ...poems[5],
    get lower() {
      return lower()
    },
  }
  const { reader } = await setup(cards)
  click('暗記を終える')
  lower.mockClear()
  click('あのふだ')
  expect(lower).not.toHaveBeenCalled()
  const second = screen.getByRole('button', { name: 'いのふだ' })
  expect(second.matches(':disabled')).toBe(true)
  fireEvent.pointerDown(second, { button: 0, isPrimary: true })
  expect(reader.cue).toHaveBeenCalledOnce()
  await next()
  expect(second.matches(':disabled')).toBe(false)
  click('いのふだ')
  expect(reader.cue).toHaveBeenCalledTimes(2)
})

it('17首の対戦を最後まで進め、結果を一度だけ渡す', async () => {
  const { reader, done } = await setup()
  click('暗記を終える')
  for (const card of poems.slice(0, 17)) {
    reader.elapsed = 250
    const button = screen.getByRole('button', { name: card.lower })
    fireEvent.pointerDown(button, { button: 0, isPrimary: true })
    expect(reader.cue).toHaveBeenCalledWith('player')
    await next(card.id === 17 ? '結果を見る' : '次の歌へ')
  }
  expect(done).toHaveBeenCalledOnce()
  expect(done.mock.calls[0][0]).toMatchObject({ player: 17, cpu: 0, won: true, level: 100, color: '青' })
})

it.each([' ', 'Enter'])('「%s」は押した時点で判定し、長押しや別の指のタップを無視する', async (key) => {
  const { reader } = await setup()
  click('暗記を終える')
  const card = screen.getByRole('button', { name: 'あのふだ' })
  const other = screen.getByRole('button', { name: 'いのふだ' })
  fireEvent.pointerDown(other, { button: 0, isPrimary: false })
  fireEvent.pointerDown(other, { button: 2, isPrimary: true })
  fireEvent.keyDown(other, { key, repeat: true })
  expect(fireEvent.keyDown(other, { key: 'Tab' })).toBe(true)
  expect(reader.cue).not.toHaveBeenCalled()
  reader.elapsed = 990
  const allowDefault = fireEvent.keyDown(card, { key })
  reader.elapsed = 1100
  await tick(40)
  fireEvent.keyUp(card, { key })
  expect(reader.cue).toHaveBeenCalledExactlyOnceWith('player')
  expect(allowDefault).toBe(false)
  expect(screen.getByText('あなたが取りました')).toBeTruthy()
})

it('両者のお手つきで17首目が同点になると、決定戦の1枚を得点に足さずに勝者を記録する', async () => {
  const cards = poems.map((card, index) => {
    if (index === 16) return { ...card, key: 'ちあ' }
    if (index === 17) return { ...card, key: 'ちい' }
    return card
  })
  const { reader, done } = await setup(cards, 75)
  click('暗記を終える')
  for (let index = 0; index < 16; index++) {
    reader.elapsed = index % 2 ? 6600 : 200
    click(cards[index].lower)
    if (index === 15) vi.mocked(Math.random).mockReturnValue(0)
    await next()
  }
  reader.elapsed = 200
  click(cards[17].lower)
  reader.elapsed = 7200
  await tick(40)
  expect(screen.getByText('時間切れ')).toBeTruthy()
  expect(screen.getByText('場 2枚')).toBeTruthy()
  await next()
  expect(screen.getByText('同点決定戦')).toBeTruthy()
  expect(done).not.toHaveBeenCalled()
  reader.elapsed = 200
  click(cards[17].lower)
  click('結果を見る')
  expect(done).toHaveBeenCalledOnce()
  expect(done.mock.calls[0][0]).toMatchObject({ won: true, player: 7, cpu: 7 })
  expect(done.mock.calls[0][0].rounds).toHaveLength(17)
  expect(done.mock.calls[0][0].decider).toMatchObject({ id: 18, taken: true, ms: 200 })
})

it('他のタブを開くと自動で中断する', async () => {
  const { reader } = await setup()
  click('暗記を終える')
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  fireEvent(document, new Event('visibilitychange'))
  expect(reader.pause).toHaveBeenCalledOnce()
  expect(screen.getByRole('dialog')).toBeTruthy()
})

it('履歴を待つ間に他のタブへ移っても、戻って再開するまで暗記時間を減らさない', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  const { reader } = await setup()
  await tick(61000)
  hidden.mockReturnValue(false)
  fireEvent(document, new Event('visibilitychange'))
  expect(reader.pause).toHaveBeenCalledOnce()
  expect(reader.play).not.toHaveBeenCalled()
  expect(screen.getByText('60秒')).toBeTruthy()
  click('再開する')
  await tick(1000)
  expect(screen.getByText('59秒')).toBeTruthy()
})

it('中断中に音声が届いたときは再開を待ち、再度中断しても歌の先頭に戻らない', async () => {
  const reader = mockReader()
  let ready!: () => void
  reader.load.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      ready = resolve
    }),
  )
  await setup(poems, 100, reader)
  click('暗記を終える')
  click('一時停止')
  await act(async () => ready())
  expect(reader.play).not.toHaveBeenCalled()
  click('再開する')
  expect(reader.play).toHaveBeenCalledOnce()
  reader.elapsed = 220
  await tick(40)
  click('一時停止')
  const card = screen.getByRole('button', { name: 'あのふだ' })
  expect((card as HTMLButtonElement).disabled).toBe(true)
  fireEvent.pointerDown(card, { button: 0, isPrimary: true })
  expect(reader.cue).not.toHaveBeenCalled()
  click('再開する')
  expect(reader.play).toHaveBeenCalledOnce()
  expect(reader.stop).not.toHaveBeenCalled()
  click('あのふだ')
  expect(reader.cue).toHaveBeenCalledWith('player')
})

it('初心者は音声の終わりからさらに札を探せる。相手より早いタップなら自分の点になる', async () => {
  const { reader } = await setup(poems, 1)
  click('暗記を終える')
  reader.elapsed = 7900
  await tick(80)
  expect(screen.getByText('読み上げ中')).toBeTruthy()
  click('あのふだ')
  expect(screen.getByText('あなたが取りました')).toBeTruthy()
  await next()
  reader.elapsed = 9560
  await tick(60)
  expect(screen.getByText('相手が取りました')).toBeTruthy()
  reader.elapsed = 10100
  await tick(500)
  expect(screen.getByText('3 / 17 首目')).toBeTruthy()
})

it('獲得後は40msごとに起きず、再開後も読み終わりに一度だけ次へ進む', async () => {
  const { reader } = await setup()
  const elapsed = vi.fn(() => 250)
  Object.defineProperty(reader, 'elapsed', { get: elapsed })
  click('暗記を終える')
  click('あのふだ')
  elapsed.mockClear()
  await tick(2000)
  expect(elapsed).not.toHaveBeenCalled()
  click('一時停止')
  await tick(8000)
  expect(reader.load).toHaveBeenCalledOnce()
  elapsed.mockReturnValue(2250)
  click('再開する')
  elapsed.mockReturnValue(7449)
  await tick(5200)
  expect(reader.load).toHaveBeenCalledOnce()
  elapsed.mockReturnValue(7450)
  await tick(40)
  expect(reader.load).toHaveBeenCalledTimes(2)
})
