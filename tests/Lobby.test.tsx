import { useState } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { Answer, Entry } from '../src/records'
import { afterEach, it, expect, vi } from 'vitest'
import { Lobby, type Manual, type Selection } from '../src/Lobby'
import { catalog } from '../src/catalog'
import timings from '../src/data/timing.json'

afterEach(cleanup)
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const poems = catalog(timings)
function lobbyWith(history: Entry[], start = vi.fn()) {
  return (
    <Lobby
      initial={{ color: '青', mode: 'practice' }}
      poems={poems}
      history={history}
      manual={{}}
      setLevel={vi.fn()}
      start={start}
      muted={false}
      toggle={vi.fn()}
    />
  )
}
const answer: Answer = { color: '青', id: 1, correct: true, hint: false, ms: 800, at: 1 }

it('練習成績は色ごとに直近10問のヒントなし正解を、その前の10問と比べる', () => {
  const start = vi.fn()
  const answers = Array.from({ length: 21 }, (_, i) => ({
    ...answer,
    at: 30 - i,
    hint: i === 0,
    correct: i < 8 || i === 10 || i > 19,
  }))
  render(lobbyWith([{ ...answer, id: 21, color: 'ピンク' }, ...answers], start))
  click('成績')
  click('練習の記録')
  const blue = within(screen.getByRole('group', { name: '青の練習成績' }))
  expect(blue.getByText('7 / 10問')).toBeTruthy()
  expect(blue.getByText('70%')).toBeTruthy()
  expect(blue.getByText('前の10問は10%')).toBeTruthy()
  const pink = within(screen.getByRole('group', { name: 'ピンクの練習成績' }))
  expect(pink.getByText('1 / 1問')).toBeTruthy()
  expect(pink.queryByText(/前の10問/)).toBeNull()
  expect(screen.getAllByText('まだ記録なし')).toHaveLength(3)
  click('ピンクを3枚練習')
  expect(start).toHaveBeenCalledWith({ mode: 'practice', color: 'ピンク', ids: expect.any(Array) })
  expect(start.mock.lastCall?.[0].ids).toHaveLength(3)
  click('対戦の記録')
  expect(screen.getByRole('heading', { name: '対戦成績' })).toBeTruthy()
})

it('別端末の正解で苦手な札がなくなったとき、空の練習を始めない', () => {
  const start = vi.fn()
  const miss = { ...answer, correct: false }
  const view = render(lobbyWith([miss], start))
  click('苦手な札')
  view.rerender(lobbyWith([answer, miss], start))
  expect(screen.getByRole('button', { name: '全20枚' }).getAttribute('aria-pressed')).toBe('true')
  click('練習をはじめる')
  expect(start).toHaveBeenCalledWith({ mode: 'practice', color: '青' })
})

it('音量やレベルに関する操作で全履歴を再集計しない', () => {
  const history = [answer]
  const view = render(lobbyWith(history))
  const read = vi.spyOn(history, 'filter')
  view.rerender(lobbyWith(history))
  expect(read).not.toHaveBeenCalled()
})
it('レベルだけを変えたときは苦手な札を再検索しない', () => {
  const color = vi.fn(() => '青' as const)
  const cards = [...poems]
  cards[0] = {
    ...poems[0],
    get color() {
      return color()
    },
  }
  const history = [answer]
  const home = (level: number) => (
    <Lobby
      initial={{ color: '青', mode: 'battle' }}
      poems={cards}
      history={history}
      manual={{ 青: level }}
      setLevel={vi.fn()}
      start={vi.fn()}
      muted={false}
      toggle={vi.fn()}
    />
  )
  const view = render(home(10))
  color.mockClear()
  view.rerender(home(11))
  expect(screen.getByText('Lv.11')).toBeTruthy()
  expect(color).not.toHaveBeenCalled()
})

function Home({ start, toggle }: { start: (choice: Selection) => void; toggle: () => void }) {
  const [manual, setManual] = useState<Manual>({})
  return (
    <Lobby
      initial={{ color: '青', mode: 'battle' }}
      history={[
        {
          color: '青',
          level: 3,
          won: true,
          player: 9,
          cpu: 8,
          automatic: true,
          rounds: [{ id: 1, taken: false, fault: true, ms: null }],
        },
      ]}
      poems={poems}
      manual={manual}
      setLevel={(color, n) => setManual({ ...manual, [color]: n })}
      muted={false}
      toggle={toggle}
      start={start}
    />
  )
}
const setup = () => {
  const start = vi.fn()
  const toggle = vi.fn()
  render(<Home start={start} toggle={toggle} />)
  return { start, toggle }
}
it('初めての色はLv.1、手動とおまかせを色別に切り替えて1〜100で遊べる', () => {
  const { start, toggle } = setup()
  click('音を消す')
  expect(toggle).toHaveBeenCalledOnce()
  const auto = screen.getByRole('switch', { name: 'おまかせ' })
  const slider = screen.getByRole('slider', { name: '相手のレベル' }) as HTMLInputElement
  expect(slider.value).toBe('4')
  expect(auto.getAttribute('aria-checked')).toBe('true')
  click('オレンジ')
  expect(slider.value).toBe('1')
  expect((screen.getByRole('button', { name: 'レベルを下げる' }) as HTMLButtonElement).disabled).toBe(true)
  click('レベルを上げる')
  expect(auto.getAttribute('aria-checked')).toBe('false')
  expect(slider.value).toBe('2')
  fireEvent.change(slider, { target: { value: '100' } })
  expect((screen.getByRole('button', { name: 'レベルを上げる' }) as HTMLButtonElement).disabled).toBe(true)
  click('レベルを下げる')
  click('対戦をはじめる')
  expect(start).toHaveBeenLastCalledWith({ color: 'オレンジ', mode: 'battle' })
  click('青')
  expect(auto.getAttribute('aria-checked')).toBe('true')
  click('オレンジ')
  expect(slider.value).toBe('99')
  fireEvent.click(auto)
  expect(slider.value).toBe('1')
  fireEvent.click(auto)
  expect(auto.getAttribute('aria-checked')).toBe('false')
})
it('配札の更新を始めたら開始ボタンを無効にし、二重起動を防ぐ', () => {
  setup()
  const button = screen.getByRole('button', { name: '対戦をはじめる' })
  const observer = new MutationObserver(() => {})
  observer.observe(button, { attributes: true, attributeFilter: ['disabled'], attributeOldValue: true })
  fireEvent.click(button)
  const changes = observer.takeRecords()
  observer.disconnect()
  expect(changes.map((change) => change.oldValue)).toEqual([null, ''])
})

it('共有からかるた日和のQRコードを表示して閉じられる', () => {
  setup()
  click('共有')
  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.getByRole('img', { name: 'かるた日和のQRコード' }).getAttribute('src')).toBe('/share.png')
  expect(dialog.getByRole('link').getAttribute('href')).toBe('https://goshiki-hyakunin-isshu.pages.dev/')
  click('閉じる')
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('遊び方、練習、ミッションと対戦を行き来する', () => {
  const { start } = setup()
  click('遊び方')
  expect(screen.getByRole('dialog').textContent).toContain('17首')
  expect(screen.getByRole('dialog').textContent).toContain('日本時間の午前0時')
  expect(screen.getByRole('dialog').textContent).toContain('おうちの設定')
  click('閉じる')
  expect(screen.queryByRole('dialog')).toBeNull()
  click('練習')
  click('練習をはじめる')
  expect(start).toHaveBeenCalledWith({ color: '青', mode: 'practice' })
  click('3枚だけ')
  click('練習をはじめる')
  expect(start.mock.lastCall?.[0].ids).toHaveLength(3)
  click('全20枚')
  click('対戦')
  click('対戦をはじめる')
  expect(start).toHaveBeenLastCalledWith({ color: '青', mode: 'battle' })
  fireEvent.click(screen.getByText('今日のミッション'))
  click('3枚だけ練習')
  expect(start.mock.lastCall?.[0].ids).toHaveLength(3)
})
it('成績・図鑑と練習で同じ札を復習できる', () => {
  const { start } = setup()
  click('成績')
  expect(screen.getByText('100%')).toBeTruthy()
  click('青の苦手な札を練習')
  expect(start).toHaveBeenCalledWith({ color: '青', mode: 'practice', ids: [1] })
  click('対戦する')
  click('図鑑')
  click('「あさ」を練習')
  expect(start).toHaveBeenLastCalledWith({ color: '青', mode: 'practice', ids: [1] })
  click('練習')
  click('苦手な札')
  click('練習をはじめる')
  expect(start).toHaveBeenLastCalledWith({ color: '青', mode: 'practice', ids: [1] })
  click('緑')
  click('練習をはじめる')
  expect(start).toHaveBeenLastCalledWith({ color: '緑', mode: 'practice' })
})

it('図鑑と遊び一覧はホームで集計した星を使い、古い札の判定を繰り返さない', async () => {
  const correct = vi.fn(() => true)
  render(
    lobbyWith([
      {
        ...answer,
        get correct() {
          return correct()
        },
      },
    ]),
  )
  correct.mockClear()
  click('図鑑')
  expect(screen.getByLabelText('星1つ')).toBeTruthy()
  click('緑 0枚 / 20枚')
  click('あそぶ')
  await screen.findByText('1 / 100首')
  expect(correct).not.toHaveBeenCalled()
})
