import { readFileSync, statSync } from 'node:fs'
import { it, expect } from 'vitest'
import { catalog } from '../src/catalog'

it.each(['fola', 'kira', 'ludo', 'nanami'])(
  '%s 各歌に対応する音声と拍の境界があり、決まり字と下の句の順に判定できる',
  (voice) => {
    const timings = JSON.parse(
      readFileSync(voice === 'fola' ? 'src/data/timing.json' : `src/data/timing-${voice}.json`, 'utf8'),
    )
    expect(timings).toHaveLength(100)
    for (const poem of catalog(timings)) {
      const { ends, lower, duration } = poem.timing
      const file = String(poem.id).padStart(3, '0')
      expect(statSync(`public/voice/${voice}/${file}.mp3`).size).toBeGreaterThan(10000)
      expect(ends).toHaveLength(poem.upper.replace(/[ ゃゅょ]/g, '').length)
      expect(ends.every((end, i) => end > (ends[i - 1] ?? 0) && end < lower)).toBe(true)
      expect(ends[poem.key.length - 1]).toBeLessThan(lower)
      expect(lower).toBeLessThan(duration)
      expect(duration).toBeGreaterThanOrEqual(4500)
      expect(duration).toBeLessThanOrEqual(16500)
    }
  },
)

it('最初の画面で使う大きな挿絵をHTMLから先に読み込む', () => {
  const html = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html')
  const image = html.querySelector('link[rel="preload"][as="image"]')?.getAttribute('href')
  expect(image).toBe('/uta.webp')
  expect(readFileSync('src/Lobby.module.css', 'utf8')).toContain(`url("${image}")`)
})

it('スマホでは小さい挿絵だけを先読みして同じファイルを背景に使う', () => {
  const html = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html')
  const images = [...html.querySelectorAll('link[rel="preload"][as="image"]')]
  expect(images.map((el) => el.getAttribute('media'))).toEqual(['(width > 530px)', '(width <= 530px)'])
  const image = images[1].getAttribute('href')
  expect(readFileSync('src/Lobby.module.css', 'utf8')).toContain(`url("${image}")`)
  expect(statSync(`.${image}`).size).toBeLessThan(200000)
})

it('ファイル名にハッシュを含むビルド資産だけを長期キャッシュする', () => {
  const directives = readFileSync('public/_headers', 'utf8').trim().split(/\r?\n/)
  expect(directives).toEqual(['/assets/*', '  Cache-Control: public, max-age=31536000, immutable'])
})

it('ビルドした配信物の中に音声のクレジットが含まれる', () => {
  const settings = JSON.parse(readFileSync('firebase.json', 'utf8'))
  expect(settings.hosting.public).toBe('dist')
  expect(readFileSync('public/about.html', 'utf8')).toContain('Fola')
})

it('うたちゃんの挿絵を背景の透ける軽いWebPで配信する', () => {
  const file = readFileSync('public/usagi.webp')
  expect(file.toString('ascii', 8, 12)).toBe('WEBP')
  expect(file.includes('ALPH')).toBe(true)
  expect(file.length).toBeLessThan(25000)
})
