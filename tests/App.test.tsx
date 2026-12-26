import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mockReader, poems } from './fixture'
import { loadResults, saveResult } from '../src/records'
import { App } from '../src/App'

const reader = mockReader()
const prepared = vi.fn()
vi.mock('../src/sound', () => {
  function FakeReader(_voice: string, first?: number) {
    prepared(first)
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
  window.localStorage.clear()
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

it('開始ボタンを無効にした次の描画機会に配札する', async () => {
  await act(async () => {
    render(<App poems={poems} />)
  })
  const start = screen.getByRole('button', { name: '対戦をはじめる' }) as HTMLButtonElement
  let renderFrame!: FrameRequestCallback
  const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    renderFrame = callback
    return 1
  })
  try {
    fireEvent.click(start)
    expect(frame).toHaveBeenCalledOnce()
    expect(start.disabled).toBe(true)
    fireEvent.click(start)
    expect(reader.resume).toHaveBeenCalledOnce()
    expect(screen.queryByText('暗記時間')).toBeNull()
    await act(async () => renderFrame(16))
    expect(screen.getByText('暗記時間')).toBeTruthy()
  } finally {
    frame.mockRestore()
  }
})

it('履歴を復元済みの対戦では配札前の準備画面を作らない', async () => {
  await act(async () => {
    render(<App poems={poems} />)
  })
  const create = vi.spyOn(document, 'createElement')
  await act(async () => {
    click('対戦をはじめる')
  })
  await screen.findByText('暗記時間')
  const created = create.mock.results.filter(({ value }) => value.tagName === 'MAIN')
  create.mockRestore()
  expect(created).toHaveLength(1)
})

it('音声の起動を待たずに配札し、起動が完了するまで再生と判定は待つ', async () => {
  let activate!: () => void
  reader.resume.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      activate = resolve
    }),
  )
  render(<App poems={poems} />)
  await act(async () => {
    click('対戦をはじめる')
  })
  expect(await screen.findAllByRole('button', { name: /のふだ/ })).toHaveLength(20)
  click('暗記を終える')
  expect(screen.getByText('読み上げを準備しています…')).toBeTruthy()
  expect(reader.play).not.toHaveBeenCalled()
  click('あのふだ')
  expect(reader.cue).not.toHaveBeenCalled()
  await act(async () => activate())
  expect(reader.play).toHaveBeenCalledOnce()
})

it('配札直後に対戦を離れたら遅い音声起動の失敗でホームを上書きしない', async () => {
  let fail!: () => void
  reader.resume.mockReturnValueOnce(
    new Promise<void>((_, reject) => {
      fail = () => reject(new Error())
    }),
  )
  render(<App poems={poems} />)
  await act(async () => {
    click('対戦をはじめる')
  })
  await screen.findByText('暗記時間')
  click('一時停止')
  click('対戦をやめる')
  await act(async () => fail())
  expect(screen.getByText('対戦をはじめる')).toBeTruthy()
  expect(reader.close).toHaveBeenCalledOnce()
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
  reader.elapsed = 12000
  for (let i = 0; i < 17; i++) {
    await screen.findByText('読み上げ中')
    const btn = screen.getByRole('button', { name: poems[i].lower })
    fireEvent.click(btn)
    click(i === 16 ? '結果を見る' : '次の歌へ')
  }
  await waitFor(() => expect(saveResult).toHaveBeenCalledOnce())
  expect(await screen.findByText(/相手の勝ち/)).toBeTruthy()
  expect(saveResult).toHaveBeenCalledWith(
    expect.objectContaining({ automatic: true, level: 1, at: expect.any(Number) }),
  )
  click('取れなかった札を練習')
  await screen.findByText('1 / 17 首目')
})

it('起動直後に対戦を押しても、履歴の復元後に正しいレベルで始まり今回の記録は1試合だけ残る', async () => {
  let resolveHistory!: (results: Awaited<ReturnType<typeof loadResults>>) => void
  vi.mocked(loadResults).mockReturnValueOnce(
    new Promise((resolve) => {
      resolveHistory = resolve
    }),
  )
  render(<App poems={poems} />)
  await act(async () => {
    click('対戦をはじめる')
  })
  expect(reader.resume).toHaveBeenCalled()
  expect(reader.load).not.toHaveBeenCalled()
  expect(prepared).toHaveBeenCalledWith(poems[0].id)
  await act(async () =>
    resolveHistory([{ color: '青', level: 20, automatic: true, player: 5, cpu: 12, won: false, rounds: [] }]),
  )
  await screen.findByText('Lv.17')
  click('暗記を終える')
  reader.elapsed = 250
  for (const [i, card] of poems.slice(0, 17).entries()) {
    await screen.findByText('読み上げ中')
    click(card.lower)
    click(i === 16 ? '結果を見る' : '次の歌へ')
  }
  await screen.findByText('あなたの勝ち！')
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

it('勝利後の再戦には次の強さを使い、対戦中にはレベルを変えない', async () => {
  await battle()
  expect(screen.getByText('Lv.1')).toBeTruthy()
  click('暗記を終える')
  reader.elapsed = 250
  for (const [i, card] of poems.slice(0, 17).entries()) {
    await screen.findByText('読み上げ中')
    click(card.lower)
    click(i === 16 ? '結果を見る' : '次の歌へ')
  }
  const next = Number((await screen.findByText(/次は Lv\./)).textContent?.split('Lv.')[1])
  expect(next).toBeGreaterThan(1)
  click('もう一度対戦')
  await screen.findByText('暗記時間')
  expect(screen.getByText(`Lv.${next}`)).toBeTruthy()
})
it('手動の強さは再読込しても変わらず、おまかせに戻すと履歴から決まる', async () => {
  const first = render(<App poems={poems} />)
  fireEvent.change(screen.getByRole('slider'), { target: { value: '98' } })
  first.unmount()
  render(<App poems={poems} />)
  expect((screen.getByRole('slider') as HTMLInputElement).value).toBe('98')
  click('対戦をはじめる')
  await screen.findByText('暗記時間')
  expect(screen.getByText('Lv.98')).toBeTruthy()
  click('一時停止')
  click('対戦をやめる')
  fireEvent.click(screen.getByRole('switch'))
  expect((screen.getByRole('slider') as HTMLInputElement).value).toBe('1')
})
it('練習を途中でやめても、回答と復習が残る', async () => {
  render(<App poems={poems} />)
  click('練習')
  click('練習をはじめる')
  await screen.findByText('1 / 20 首目')
  click('ヒント')
  click('いのふだ')
  click('練習をやめる')
  expect(saveResult).toHaveBeenCalledWith(
    expect.objectContaining({ id: 1, correct: false, hint: true, at: expect.any(Number) }),
  )
  click('図鑑')
  expect(screen.getByText('復習')).toBeTruthy()
})
it('ミッションの3問練習から同じ色で対戦できる', async () => {
  render(<App poems={poems} />)
  fireEvent.click(screen.getByText('今日のミッション'))
  click('3枚だけ練習')
  for (let i = 1; i <= 3; i++) {
    await screen.findByText(`${i} / 3 首目`)
    const key = screen.getByRole('heading').textContent
    click(`${key}のふだ`)
    click(i === 3 ? '結果を見る' : '次の歌へ')
  }
  expect(screen.getByText('2 / 3')).toBeTruthy()
  expect(screen.getByText('星がついた札 3枚')).toBeTruthy()
  expect(screen.getByText('覚えた札 0枚')).toBeTruthy()
  click('この色で対戦')
  await screen.findByText('暗記時間')
  expect(reader.close).toHaveBeenCalledOnce()
})

it('結果が見えた直後に再読み込みしても成績が消えないよう、保存完了後に結果へ進む', async () => {
  let release!: () => void
  vi.mocked(saveResult).mockReturnValueOnce(
    new Promise((resolve) => {
      release = resolve
    }),
  )
  await battle()
  click('暗記を終える')
  reader.elapsed = 250
  for (const [i, card] of poems.slice(0, 17).entries()) {
    await screen.findByText('読み上げ中')
    click(card.lower)
    click(i === 16 ? '結果を見る' : '次の歌へ')
  }
  expect(screen.queryByText('あなたの勝ち！')).toBeNull()
  expect(screen.getByRole('status').textContent).toContain('成績を保存')
  await act(async () => release())
  expect(await screen.findByText('あなたの勝ち！')).toBeTruthy()
})

it('設定を保存できない場合も知らせて、この画面ではレベルを変更できる', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw Error('読込不可')
  })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('保存不可')
  })
  await act(async () => {
    render(<App poems={poems} />)
  })
  click('レベルを上げる')
  expect(screen.getByRole('alert').textContent).toContain('レベル設定')
  expect(screen.getByText('Lv.2')).toBeTruthy()
})

it('読み手はFolaで始まり、おうちの設定で選んだ声を次回も使える', async () => {
  const first = render(<App poems={poems} />)
  expect(screen.getByRole('button', { name: 'おうちの設定' }).textContent).toContain('設定')
  click('おうちの設定')
  const voices = await screen.findByRole('combobox', { name: '読み手' })
  expect(voices).toHaveProperty('value', 'fola')
  expect(Array.from(voices.children, (o) => o.getAttribute('value'))).toEqual([
    'fola',
    'kira',
    'ludo',
    'nanami',
  ])
  fireEvent.change(voices, { target: { value: 'ludo' } })
  expect(screen.getByLabelText('読み手の試聴').getAttribute('src')).toBe('/voice/ludo/056.mp3')
  first.unmount()
  render(<App poems={poems} />)
  click('おうちの設定')
  expect(await screen.findByRole('combobox', { name: '読み手' })).toHaveProperty('value', 'ludo')
})

it('無効な読み手はFolaで始まり、保存できなくても試聴できる', async () => {
  localStorage.setItem('karuta-voice', 'constructor')
  render(<App poems={poems} />)
  click('おうちの設定')
  const voices = await screen.findByRole('combobox', { name: '読み手' })
  expect(voices).toHaveProperty('value', 'fola')
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw new Error('保存不可')
  })
  try {
    fireEvent.change(voices, { target: { value: 'kira' } })
    expect(screen.getByText(/読み手の設定を保存できません/)).toBeTruthy()
    expect(screen.getByLabelText('読み手の試聴').getAttribute('src')).toBe('/voice/kira/056.mp3')
  } finally {
    blocked.mockRestore()
  }
})

it('20枚の位置を保ち、誤答しても取り直して全札の時間を記録する', async () => {
  reader.elapsed = 1250
  render(<App poems={poems} />)
  click('練習')
  click('練習をはじめる')
  await screen.findByText('1 / 20 首目')
  expect(screen.getAllByRole('button', { name: /のふだ/ })).toHaveLength(20)
  const last = screen.getByRole('button', { name: 'とのふだ' })
  click('いのふだ')
  expect(screen.getByText('1 / 20 首目')).toBeTruthy()
  expect(screen.getByText(/もう一度選ぼう/)).toBeTruthy()
  for (const [i, p] of poems.entries()) {
    await screen.findByText(`${i + 1} / 20 首目`)
    expect(screen.getAllByRole('button', { name: /のふだ/ })).toHaveLength(20 - i)
    expect(last.isConnected).toBe(true)
    click(p.lower)
  }
  expect(saveResult).toHaveBeenCalledTimes(20)
  expect(screen.getByText('19 / 20')).toBeTruthy()
  expect(screen.getByText('1位')).toBeTruthy()
  click('ホームに戻る')
  click('ランキング')
  expect(screen.getByText('0:25.00')).toBeTruthy()
  click('閉じる')
  click('下の句から')
  click('ランキング')
  expect(screen.queryByText('1位')).toBeNull()
})

it('下の句から読み、上の句を取って聞き直し時間も計る', async () => {
  reader.elapsed = 4000
  render(<App poems={poems} />)
  click('練習')
  click('下の句から')
  click('練習をはじめる')
  await screen.findByText('あのふだ')
  expect(reader.play).toHaveBeenCalledWith(3500)
  expect(screen.getAllByRole('button', { name: /のうた/ })).toHaveLength(20)
  click('もう一度聞く')
  click('ヒント')
  click('あのうた')
  await screen.findByText('2 / 20 首目')
  expect(screen.getByRole('timer').textContent).toBe('0:01.50')
  click('練習をやめる')
  click('ランキング')
  expect(screen.queryByText('1位')).toBeNull()
})

it('下の句からの完走は専用ランキングに残し、通常練習の星を表示しない', async () => {
  reader.elapsed = 5000
  render(<App poems={poems} />)
  click('練習')
  click('下の句から')
  click('練習をはじめる')
  for (const p of poems) {
    await screen.findByText(p.lower)
    click(p.upper)
  }
  // 最後の札のタッチを離した位置に結果画面のボタンが現れても起動しない。
  const battle = screen.getByRole('button', { name: 'この色で対戦' })
  fireEvent.click(battle, { detail: 1 })
  expect(screen.getByText('0:30.00')).toBeTruthy()
  expect(saveResult).not.toHaveBeenCalled()
  expect(screen.queryByText(/星がついた札/)).toBeNull()
  click('もう一度練習')
  await screen.findByText('1 / 20 首目')
  expect(screen.getAllByRole('button', { name: /のうた/ })).toHaveLength(20)
})
