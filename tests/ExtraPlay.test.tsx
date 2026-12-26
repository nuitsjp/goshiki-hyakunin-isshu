import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { it, vi, expect, beforeEach, afterEach } from 'vitest'
import { App } from '../src/App'
import { catalog } from '../src/catalog'
import timings from '../src/data/timing.json'
import { mockReader } from './fixture'
import type { Entry, Result } from '../src/records'
import { loadResults, saveResult } from '../src/records'

const reader = mockReader()
vi.mock('../src/sound', () => {
  function FakeReader() {
    return reader
  }
  return { Reader: FakeReader }
})
vi.mock('../src/records', async (orig) => ({
  ...(await orig<typeof import('../src/records')>()),
  loadResults: vi.fn(),
  saveResult: vi.fn(),
}))
const cards = catalog(timings)
const match: Result = {
  rounds: cards.slice(0, 17).map(({ id }) => ({ id, taken: true, ms: 5900, fault: false })),
  at: Date.now(),
  color: '青',
  level: 2,
  player: 17,
  cpu: 0,
  won: true,
}
beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0.9999)
  vi.mocked(saveResult).mockResolvedValue()
  reader.elapsed = 0
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.useRealTimers()
})
const btn = (name: string | RegExp) => screen.getByRole('button', { name })
const click = (name: string | RegExp) => fireEvent.click(btn(name))
const see = async (name: string | RegExp) => screen.findByRole('button', { name }, { timeout: 2400 })
async function open(topic: string, history: Entry[] = []) {
  vi.mocked(loadResults).mockResolvedValue(history)
  render(<App poems={cards} />)
  click('あそぶ')
  await see(topic)
  click(topic)
}
it('一音でも早くでストップ・続き・前の記録を比べ、間違えたら続きを聞く', async () => {
  await open('一音でも早く', [
    { play: 'listen', id: 1, ms: 1500, color: '青', correct: true, hint: false, at: 1 },
  ])
  click('はじめる')
  await see('ストップ')
  reader.elapsed = 10
  click('ストップ')
  expect(screen.getByText(/もう少し聞いて/)).toBeTruthy()
  expect(btn(cards[0].lower)).toHaveProperty('disabled', true)
  reader.elapsed = 520
  click('ストップ')
  expect(reader.stop).toHaveBeenCalled()
  click('続きから聞く')
  expect(reader.play).toHaveBeenCalledWith(520)
  reader.elapsed = 650
  click('ストップ')
  click(cards[0].lower)
  expect(screen.getByText(/前は.*音/)).toBeTruthy()
  expect(saveResult).toHaveBeenCalledWith(expect.objectContaining({ ms: 650, play: 'listen', correct: true }))
  click('次の歌へ')
  await see('ストップ')
  reader.elapsed = 820
  click('ストップ')
  click(cards[0].lower)
  expect(reader.play).toHaveBeenCalledWith(820)
  click('ストップ')
  click(cards[1].lower)
  click('次の歌へ')
  await see('ストップ')
  click('ストップ')
  click(cards[2].lower)
  click('結果を見る')
  expect(screen.getByText(/2枚/)).toBeTruthy()
  click('もう一度')
  await see('ストップ')
  click('戻る')
  await see('あそび一覧')
})
it('うたちゃんに教えた歌を、本人がお手本で取る。音声失敗はやり直す', async () => {
  await open('うたちゃんの先生')
  reader.load.mockRejectedValueOnce(Error())
  click('あさを教える')
  await see('もう一度読み込む')
  const timer = vi.spyOn(window, 'setInterval')
  click('もう一度読み込む')
  await see('ヒント')
  expect(screen.getByText(/つづきの札をえらんで/)).toBeTruthy()
  expect(timer.mock.calls.some(([, delay]) => delay === 40)).toBe(false)
  timer.mockRestore()
  click('ヒント')
  click(cards[0].lower)
  expect(saveResult).toHaveBeenCalledWith(expect.objectContaining({ id: 1, play: 'teach', hint: true }))
  click('うたちゃんの番')
  expect(screen.getByText(/覚えたよ/)).toBeTruthy()
  click('先生にもどる')
  await see('あさを教える')
  expect(screen.getByText('教えたよ')).toBeTruthy()
})
it('昨日教えた札はうたちゃんが自分で取れる。子どもの成績に加えない', async () => {
  await open('うたちゃんの先生', [
    { play: 'teach', id: 1, color: '青', at: 1, ms: 45, hint: false, correct: true },
  ])
  click('あさを教える')
  await see('うたちゃんにまかせる')
  click('うたちゃんにまかせる')
  expect(btn(cards[0].lower)).toHaveProperty('disabled', true)
  reader.elapsed = 1250
  await screen.findByText(/ひとりで取れたよ/)
  expect(btn(cards[0].lower).getAttribute('data-state')).toBe('cpu')
  expect(saveResult).not.toHaveBeenCalled()
  click('先生にもどる')
  await see('あさを教える')
})
it('教え直しと復習、表示中断と再開', async () => {
  await open('うたちゃんの先生', [
    { play: 'teach', id: 1, color: '青', at: 1, ms: 45, hint: false, correct: true },
  ])
  click('あさを教える')
  await see('ヒント')
  click('一時停止')
  click('再開する')
  click(cards[1].lower)
  click('もう一度')
  await see('ヒント')
  click('もう一度聞く')
  click(cards[0].lower)
  click('うたちゃんの番')
  click('先生にもどる')
  await see('あそび一覧')
  click('あそび一覧')
  await see('日本全国の旅')
})
it('決まり字まで待って取る。早すぎた札と正しい札を区別する', async () => {
  await open('決まり字！いまだ！')
  click('はじめる')
  await see('ここを押す')
  click('ここを押す')
  click(cards[0].lower)
  expect(screen.getByText(/早かった/)).toBeTruthy()
  click('次の歌へ')
  await see('ここを押す')
  click('ここを押す')
  reader.elapsed = 610
  click(cards[1].lower)
  expect(saveResult).toHaveBeenLastCalledWith(expect.objectContaining({ play: 'flick', correct: true }))
  click('次の歌へ')
  await see('ここを押す')
  click('ここを押す')
  click(cards[3].lower)
  click('結果を見る')
  expect(screen.getByText(/1枚/)).toBeTruthy()
})
it('旅先で対戦し、時間切れの後で勝って思い出を受け取る', async () => {
  await open('日本全国の旅')
  click(/吉野へ/)
  await see(cards[0].lower)
  reader.elapsed = 12500
  await screen.findByText(/うたちゃんが取ったよ/)
  click('もう一度')
  reader.elapsed = 200
  await see(cards[0].lower)
  click(cards[0].lower)
  expect(saveResult).toHaveBeenLastCalledWith(expect.objectContaining({ play: 'trip', correct: true }))
  click('旅にもどる')
  await see(/竜田川へ/)
  expect(btn(/竜田川へ/)).toHaveProperty('disabled', false)
})
it('親子が17枚集めたときだけ、ヒントと取り直しを除いた記録を残す', async () => {
  const inspect = vi.fn(() => 'listen' as const)
  await open('かぞくで協力かるた', [
    {
      id: 1,
      get play() {
        return inspect()
      },
      at: 1,
      hint: false,
      color: '青',
      correct: true,
      ms: 450,
    },
  ])
  inspect.mockClear()
  click('はじめる')
  for (let i = 0; i < 17; i++) {
    await see('札をひらく')
    if (i === 1) click('ヒント')
    click('札をひらく')
    if (i === 0) click(cards[1].lower)
    click(cards[i].lower)
    click(i === 16 ? '結果を見る' : '次の歌へ')
  }
  expect(inspect).not.toHaveBeenCalled()
  expect(screen.getByText(/一度で取れた札.*15枚/)).toBeTruthy()
  expect(saveResult).toHaveBeenCalledTimes(1)
  expect(saveResult).toHaveBeenCalledWith(expect.objectContaining({ special: 'pair', player: 15 }))
})
it('以前の17首と対戦し、前回取れなかった上の句を数える', async () => {
  await open('前の自分と対戦', [match])
  click(/自己ベスト/)
  await see('暗記を終える')
  expect(screen.getByText('前の自分')).toBeTruthy()
  click('暗記を終える')
  for (let i = 0; i < 17; i++) {
    await waitFor(() => expect(btn(cards[i].lower)).toHaveProperty('disabled', false))
    click(cards[i].lower)
    click(i === 16 ? '結果を見る' : '次の歌へ')
  }
  await screen.findByText(/新しく上の句で取れた札/)
  expect(saveResult).toHaveBeenCalledWith(expect.objectContaining({ special: 'echo', player: 17 }))
  click('もう一度対戦')
  await see('暗記を終える')
  click('一時停止')
  click('対戦をやめる')
  await see('あそび一覧')
}, 15000)
it('図鑑から絵巻を開く', async () => {
  vi.mocked(loadResults).mockResolvedValue([])
  render(<App poems={cards} />)
  click('図鑑')
  click('絵巻物をひらく')
  await see('あさの絵巻')
})
