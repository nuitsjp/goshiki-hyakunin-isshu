import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PlayMenu } from '../src/PlayMenu'
import { Scene } from '../src/Scene'
import art from '../src/data/scroll.json'
import { catalog } from '../src/catalog'
import timings from '../src/data/timing.json'
import type { Entry, Result, Answer } from '../src/records'
import { book } from '../src/progress'
import { route } from '../src/outings'
const poems = catalog(timings)
const match: Result = {
  color: '青',
  level: 1,
  player: 17,
  cpu: 0,
  won: true,
  at: Date.now(),
  rounds: poems.slice(0, 17).map((p) => ({ id: p.id, ms: 420, taken: true, fault: false })),
}
const answer: Answer = { color: '青', id: 1, correct: true, ms: 900, at: Date.now(), hint: false }
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
afterEach(cleanup)
const menu = (history: Entry[] = []) => {
  const start = vi.fn(),
    choose = vi.fn()
  render(<PlayMenu color="青" marks={book(poems, history)} history={history} choose={choose} start={start} />)
  return { start, choose }
}
it('絵巻をめくっても旅の履歴を読み直さない', () => {
  const visited = vi.fn(() => true)
  menu([
    {
      ...answer,
      play: 'trip',
      get correct() {
        return visited()
      },
    },
  ])
  visited.mockClear()
  click('百首の絵巻物')
  click('あさの絵巻')
  click('次の歌')
  expect(visited).not.toHaveBeenCalled()
})
it('七つの遊びから色を選択し、説明を確認してから開始できる', () => {
  const { start, choose } = menu()
  click('黄')
  expect(choose).toHaveBeenCalledWith('黄')
  for (const [name, kind] of [
    ['一音でも早く', 'listen'],
    ['決まり字！いまだ！', 'flick'],
    ['かぞくで協力かるた', 'pair'],
  ]) {
    click(name)
    click('はじめる')
    expect(start).toHaveBeenLastCalledWith({ mode: 'play', color: '青', adventure: { kind } })
    click('あそび一覧')
  }
  click('前の自分と対戦')
  expect(screen.getByRole('button', { name: /きのう/ })).toHaveProperty('disabled', true)
  click('まずは対戦する')
  expect(start).toHaveBeenLastCalledWith({ color: '青', mode: 'battle' })
})
it('昔の対戦を選ぶ。家族の記録と教えた札を見てもう一度教える', () => {
  const { start } = menu([match, { ...match, special: 'pair' }, { ...answer, play: 'teach', at: 1 }])
  click('前の自分と対戦')
  click(/自己ベスト/)
  expect(start.mock.lastCall?.[0].adventure.game).toEqual(match)
  click('あそび一覧')
  click('かぞくで協力かるた')
  expect(screen.getByText(/家族のベスト/)).toBeTruthy()
  click('あそび一覧')
  click('うたちゃんの先生')
  expect(screen.getByText(/もう一度/)).toBeTruthy()
  click('あさを教える')
  expect(start.mock.lastCall?.[0].adventure).toEqual({ kind: 'teach', id: 1 })
})
it('絵巻の未達・王冠・別の歌、旅の行き先と思い出を確認する', () => {
  const { start } = menu([match, match, match, { ...answer, id: route[0].id, play: 'trip' }])
  click('百首の絵巻物')
  click('あさの絵巻')
  expect(screen.getByText(/青の絵巻.*1 \/ 20首/)).toBeTruthy()
  expect(screen.getByText(/坂上是則/)).toBeTruthy()
  click('次の歌')
  expect(screen.getByText(/柿本人麻呂/)).toBeTruthy()
  click('前の歌')
  click('この札を練習')
  expect(start.mock.lastCall?.[0].ids).toEqual([1])
  click('絵巻一覧')
  click('わの絵巻')
  expect(screen.getByText(/まだ星が/)).toBeTruthy()
  click('あそび一覧')
  click('日本全国の旅')
  expect(screen.getByText(/旅の思い出/)).toBeTruthy()
  expect(screen.getByText(/たつたがわ.*へ行く/)).toBeTruthy()
  click(/竜田川へ/)
  expect(start.mock.lastCall?.[0]).toEqual({ mode: 'play', color: '緑', adventure: { kind: 'trip', id: 67 } })
})
it('全百首に作者と歌の物語があり、演出は星の数に合わせる', () => {
  expect(art).toHaveLength(100)
  expect(new Set(art.map((p) => p[0])).size).toBe(100)
  const { container } = render(poems.map((p) => <Scene key={p.id} id={p.id} stars={p.id % 4} />))
  for (const [i, [n, artist, story, theme]] of art.entries()) {
    expect(artist && story && theme && n).toBeTruthy()
    const figure = container.children[i] as HTMLElement
    expect(figure.getAttribute('data-stars')).toBe(String((i + 1) % 4))
    expect(within(figure).getByRole('img')).toBeTruthy()
  }
})
