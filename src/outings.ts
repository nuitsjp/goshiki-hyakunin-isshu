import type { Entry, Result, Answer } from './records'
import { jstDayStart } from './progress'
import { shuffle, type Poem, type Round } from './game'

export type Adventure =
  | { kind: 'echo'; game: Result; label: string }
  | { kind: 'pair' | 'listen' | 'flick' }
  | { kind: 'teach' | 'trip'; id: number }
const day = 86400000
export function rivals(history: Entry[], color: string, now: number) {
  type Dated = Result & { at: number }
  const today = jstDayStart(now)
  let yesterday: Dated | undefined
  let weekAgo: Dated | undefined
  let first: Dated | undefined
  let best: Dated | undefined
  for (const entry of history) {
    if (!('rounds' in entry) || entry.special || entry.color !== color) continue
    const at = entry.at
    if (at === undefined) continue
    const match = entry as Dated
    if (at >= today - day && at < today) yesterday ??= match
    if (at >= today - 7 * day && at < today - 6 * day) weekAgo ??= match
    first = match
    if (!best || match.player > best.player) best = match
  }
  return [
    { label: 'きのう', game: yesterday },
    { label: '1週間前', game: weekAgo },
    { label: 'はじめての日', game: first },
    { label: '自己ベスト', game: best },
  ]
}

export function newWins(cards: Poem[], now: Round[], before: Round[]) {
  const lowerById = Object.fromEntries(cards.map((p) => [p.id, p.timing.lower]))
  return now.filter((r, i) => {
    const lower = lowerById[r.id]
    return r.ms !== null && r.ms < lower && (before[i].ms ?? lower) >= lower
  }).length
}

export function stoppedAt(card: Poem, ms: number) {
  return Math.max(card.key.length, card.timing.ends.filter((t) => t <= ms).length)
}

export function targetGroup(cards: Poem[]) {
  const groups = new Map<string, Poem[]>()
  for (const card of cards) {
    const key = card.key[0]
    groups.set(key, [...(groups.get(key) ?? []), card])
  }
  return shuffle([...groups.values()].filter((g) => g.length > 1).flat())
}

export function teacher(history: Entry[], now: number) {
  const learned = new Set<number>()
  const review: number[] = []
  for (const entry of history) {
    if (!('id' in entry) || entry.play !== 'teach' || !entry.correct || learned.has(entry.id)) continue
    learned.add(entry.id)
    if (entry.at < jstDayStart(now)) review.push(entry.id)
  }
  return { learned, review }
}

export function visited(history: Entry[]) {
  const stamps = new Set<number>()
  for (const entry of history) {
    if ('id' in entry && entry.play === 'trip' && entry.correct) stamps.add(entry.id)
  }
  return stamps
}
export function bestTime(history: Entry[], id: number) {
  return history.find(
    (e): e is Answer => 'id' in e && e.play === 'listen' && e.id === id && e.correct && !e.hint,
  )
}

export const route = [
  { id: 1, place: '吉野', kana: 'よしの', pref: '奈良', note: '朝の雪が月の光に見えたよ。' },
  { id: 67, place: '竜田川', kana: 'たつたがわ', pref: '奈良', note: 'もみじが川を赤くそめたよ。' },
  {
    id: 83,
    place: '宇治川',
    kana: 'うじがわ',
    pref: '京都',
    note: 'きりの間から、魚をとるしかけのくいが見えたよ。',
  },
  {
    id: 45,
    place: '天の橋立',
    kana: 'あまのはしだて',
    pref: '京都',
    note: '海をわたる橋のように、細い砂浜がのびるよ。',
  },
  {
    id: 46,
    place: '逢坂の関',
    kana: 'おうさかのせき',
    pref: '滋賀',
    note: '都を出入りする人が行きかう道だよ。',
  },
  { id: 30, place: '田子の浦', kana: 'たごのうら', pref: '静岡', note: '海の向こうに雪の富士山が見えるよ。' },
  {
    id: 33,
    place: '筑波山',
    kana: 'つくばさん',
    pref: '茨城',
    note: '二つの峰から流れる水が、やがて深い川になるよ。',
  },
  {
    id: 16,
    place: '信夫の里',
    kana: 'しのぶのさと',
    pref: '福島',
    note: 'もじれた模様の布で知られた土地だよ。',
  },
  { id: 100, place: '雄島', kana: 'おしま', pref: '宮城', note: '松島の海で働く人のそでを思いうかべよう。' },
  {
    id: 61,
    place: '小倉山',
    kana: 'おぐらやま',
    pref: '京都',
    note: '秋のもみじ。もう少し散らずに待ってほしいね。',
  },
  {
    id: 48,
    place: '住の江',
    kana: 'すみのえ',
    pref: '大阪',
    note: 'よせては返す波と、夜の夢をかさねた歌だよ。',
  },
  {
    id: 44,
    place: '淡路島',
    kana: 'あわじしま',
    pref: '兵庫',
    note: '海を行きかう千鳥の声に耳をすませよう。',
  },
]
