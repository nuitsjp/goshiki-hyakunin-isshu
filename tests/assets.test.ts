import { readFileSync, statSync } from 'node:fs'
import { it, expect } from 'vitest'
import { catalog } from '../src/catalog'
import timings from '../src/data/timing.json'

it('各歌に対応する音声と拍の境界があり、決まり字と下の句の順に判定できる', () => {
  expect(timings).toHaveLength(100)
  for (const poem of catalog(timings)) {
    const { ends, lower, duration } = poem.timing
    const file = String(poem.id).padStart(3, '0')
    expect(statSync(`public/voice/${file}.mp3`).size).toBeGreaterThan(10000)
    expect(ends).toHaveLength(poem.upper.replace(/[ ゃゅょ]/g, '').length)
    expect(ends.every((end, i) => end > (ends[i - 1] ?? 0) && end < lower)).toBe(true)
    expect(ends[poem.key.length - 1]).toBeLessThan(lower)
    expect(lower).toBeLessThan(duration)
    expect(duration).toBeGreaterThanOrEqual(6500)
    expect(duration).toBeLessThanOrEqual(7500)
  }
})

it('ビルドした配信物の中に音声のクレジットが含まれる', () => {
  const settings = JSON.parse(readFileSync('firebase.json', 'utf8'))
  expect(settings.hosting.public).toBe('dist')
  expect(readFileSync('public/about.html', 'utf8')).toContain('Mei')
})
