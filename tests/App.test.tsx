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
  await waitFor(() => expect(reader.load).toHaveBeenCalledWith(1, 2))
}
it('読み上げを準備し、音量を切り替え、中断時に後片付けする', async () => {
  await battle()
  click('音を消す')
  expect(reader.mute).toHaveBeenLastCalledWith(true)
  click('一時停止')
  click('対戦をやめる')
  expect(reader.close).toHaveBeenCalled()
  click('音を出す')
  click('練習')
  click('練習をはじめる')
  await screen.findByText('1 / 20 首目')
  expect(reader.load).toHaveBeenLastCalledWith(1, 2)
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
  await waitFor(() => expect(reader.load).toHaveBeenCalledWith(1, 2))
})

it('2首目の通信が失敗しても試合を保ったまま同じ歌を再取得できる', async () => {
  await battle()
  click('暗記を終える')
  await screen.findByText('読み上げ中')
  reader.elapsed = 250
  click('あのふだ')
  reader.load.mockRejectedValueOnce(new Error())
  click('次の歌へ')
  await screen.findByText(/音声を読み込めませんでした/)
  click('もう一度読み込む')
  await screen.findByText('読み上げ中')
  expect(reader.load).toHaveBeenLastCalledWith(2, 3)
  expect(screen.getByText('2 / 17 首目')).toBeTruthy()
  expect(screen.getAllByRole('button', { name: /のふだ/ })).toHaveLength(19)
  expect(screen.getByText('1')).toBeTruthy()
  expect(reader.close).not.toHaveBeenCalled()
})

it('音声を再生できない場合はホームに戻れる', async () => {
  reader.resume.mockRejectedValueOnce(new Error())
  render(<App poems={poems} />)
  click('対戦をはじめる')
  await screen.findByRole('alert')
  click('ホームに戻る')
  expect(screen.getByText('対戦をはじめる')).toBeTruthy()
  expect(reader.close).toHaveBeenCalledOnce()
})

it('対戦後に一度保存し、取り逃した札を練習する', async () => {
  await battle()
  click('暗記を終える')
  reader.elapsed = 6400
  for (let i = 0; i < 17; i++) {
    await screen.findByText('読み上げ中')
    const btn = screen.getByRole('button', { name: poems[i].lower })
    fireEvent.click(btn)
    click(i === 16 ? '結果を見る' : '次の歌へ')
  }
  await waitFor(() => expect(saveResult).toHaveBeenCalledOnce())
  expect(screen.getByText(/相手の勝ち/)).toBeTruthy()
  click('取れなかった札を練習')
  await screen.findByText('1 / 17 首目')
})

it('過去の成績が後で届いても先に終了した試合を残す', async () => {
  let resolveHistory!: (results: Awaited<ReturnType<typeof loadResults>>) => void
  vi.mocked(loadResults).mockReturnValueOnce(
    new Promise((resolve) => {
      resolveHistory = resolve
    }),
  )
  await battle()
  click('暗記を終える')
  reader.elapsed = 250
  for (const [index, card] of poems.slice(0, 17).entries()) {
    await screen.findByText('読み上げ中')
    click(card.lower)
    click(index === 16 ? '結果を見る' : '次の歌へ')
  }
  await act(async () => {
    resolveHistory([{ color: '青', level: 2, player: 6, cpu: 11, won: false, rounds: [] }])
  })
  click('ホームに戻る')
  click('成績')
  expect(screen.getByText('2戦 1勝')).toBeTruthy()
})

it('音声の準備中でも暗記でき、開始後は音が出るまで判定しない', async () => {
  let ready!: () => void
  reader.load.mockReturnValueOnce(
    new Promise<void>((r) => {
      ready = r
    }),
  )
  await battle()
  click('あのふだ')
  expect(screen.getByText('あのうた')).toBeTruthy()
  click('暗記を終える')
  expect(screen.getByText('読み上げを準備しています…')).toBeTruthy()
  expect((screen.getByRole('button', { name: 'あのふだ' }) as HTMLButtonElement).disabled).toBe(true)
  expect(reader.play).not.toHaveBeenCalled()
  await act(async () => ready())
  expect(reader.play).toHaveBeenCalledOnce()
})

it('退出後の音声エラーでホームを上書きしない', async () => {
  let fail!: () => void
  reader.load.mockReturnValueOnce(
    new Promise<void>((_, reject) => {
      fail = () => reject(new Error())
    }),
  )
  await battle()
  click('一時停止')
  click('対戦をやめる')
  await act(async () => fail())
  expect(screen.getByText('対戦をはじめる')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('練習をやめた後で読み込みが完了しても再生しない', async () => {
  let ready!: () => void
  reader.load.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      ready = resolve
    }),
  )
  render(<App poems={poems} />)
  click('練習')
  click('練習をはじめる')
  await screen.findByRole('button', { name: '練習をやめる' })
  await waitFor(() => expect(reader.load).toHaveBeenCalledOnce())
  click('練習をやめる')
  await act(async () => ready())
  expect(reader.play).not.toHaveBeenCalled()
  expect(screen.getByText('練習をはじめる')).toBeTruthy()
})

it('練習の音声も再試行して同じ問題に戻れる', async () => {
  reader.load.mockRejectedValueOnce(new Error())
  render(<App poems={poems} />)
  click('練習')
  click('練習をはじめる')
  await screen.findByRole('alert')
  click('もう一度読み込む')
  await screen.findByText('1 / 20 首目')
  expect(reader.load).toHaveBeenLastCalledWith(1, 2)
  expect(reader.play).toHaveBeenCalledOnce()
})

it('保存先が開けないことを表示する', async () => {
  vi.mocked(loadResults).mockRejectedValue(new Error())
  await act(async () => {
    render(<App poems={poems} />)
  })
  expect(screen.getByRole('alert').textContent).toContain('成績')
})
