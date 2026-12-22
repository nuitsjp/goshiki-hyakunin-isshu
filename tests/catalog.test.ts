import { expect, it } from 'vitest'
import { catalog } from '../src/catalog'
import { colors, prefix } from '../src/game'

it('原本と音声を同じ順番で結び、各色に20枚の札がある', () => {
  const markers = Array.from({ length: 100 }, (_, i) => ({ ends: [], lower: i, duration: 7000 }))
  const poems = catalog(markers)
  expect(poems).toHaveLength(100)
  for (const color of colors) {
    const deck = poems.filter((p) => p.color === color)
    expect(deck).toHaveLength(20)
    for (const p of deck) {
      expect(p.timing).toBe(markers[p.id - 1])
      expect(p.lower).toMatch(/^[ぁ-ゖ]+ [ぁ-ゖ]+$/)
      expect(p.key).toBe(prefix([p, ...deck.filter((q) => p !== q)]))
      expect(p.upper.startsWith(p.key)).toBe(true)
    }
  }
  expect(poems[75].lower).toBe('ひとこそしらね かわくまもなし')
  expect(poems[77].lower).toBe('けふをかぎりの いのちともがな')
  expect(poems[87].key).toBe('おおけ')
  expect(poems[88].key).toBe('おおこ')
})
