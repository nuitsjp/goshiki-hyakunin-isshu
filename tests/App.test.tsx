import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mockReader, poems } from './fixture'
import { loadResults, saveResult } from '../src/records'
import { App } from '../src/App'

const reader = mockReader()
vi.mock('../src/sound', () => {
  function FakeReader() {
    return reader
  }
  return { Reader: FakeReader }
})
vi.mock('../src/records', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/records')>()),
  loadResults: vi.fn(),
  saveResult: vi.fn(),
}))
beforeEach(() => {
  vi.mocked(loadResults).mockResolvedValue([])
  vi.mocked(saveResult).mockResolvedValue()
  vi.spyOn(Math, 'random').mockReturnValue(0.999)
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
async function battle() {
  render(<App poems={poems} />)
  click('対戦をはじめる')
  await screen.findByText('暗記時間')
}
it('読み上げを準備し、音量を切り替え、中断時に後片付けする', async () => {
  await battle()
  expect(reader.load).toHaveBeenCalledWith(poems.map((p) => p.id))
  click('音を消す')
  expect(reader.mute).toHaveBeenLastCalledWith(true)
  click('一時停止')
  click('対戦をやめる')
  expect(reader.close).toHaveBeenCalled()
  click('音を出す')
  click('練習')
  click('練習をはじめる')
  await screen.findByText('1 / 20 首目')
  click('練習をやめる')
  expect(reader.close).toHaveBeenCalledTimes(2)
})

it('読込失敗を伝え、次の対戦を開始できる', async () => {
  reader.load.mockRejectedValueOnce(new Error())
  render(<App poems={poems} />)
  click('対戦をはじめる')
  await screen.findByText(/音声を読み込めませんでした/)
  click('ホームに戻る')
  click('対戦をはじめる')
  await screen.findByText('暗記時間')
})

it('対戦後に一度保存し、取り逃した札を練習する', async () => {
  await battle()
  click('暗記を終える')
  reader.elapsed = 6400
  for (let i = 0; i < 17; i++) {
    const btn = screen.getByRole('button', { name: poems[i].lower })
    fireEvent.click(btn)
    click(i === 16 ? '結果を見る' : '次の歌へ')
  }
  await waitFor(() => expect(saveResult).toHaveBeenCalledOnce())
  expect(screen.getByText(/相手の勝ち/)).toBeTruthy()
  click('取れなかった札を練習')
  await screen.findByText('1 / 17 首目')
})

it('保存先が開けないことを表示する', async () => {
  vi.mocked(loadResults).mockRejectedValue(new Error())
  await act(async () => {
    render(<App poems={poems} />)
  })
  expect(screen.getByRole('alert').textContent).toContain('成績')
})
