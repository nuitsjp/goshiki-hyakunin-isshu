import type { Poem } from './game'
import { battles, type Entry, type Result } from './records'

const JST_OFFSET = 9 * 60 * 60 * 1000
const DAY = 24 * 60 * 60 * 1000

export function jstDayStart(now: number) {
  const jst = new Date(now + JST_OFFSET)
  return Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate()) - JST_OFFSET
}

function newMark(card: Poem) {
  return { card, stars: 0, crown: false, review: false, misses: 0, clean: 0, fast: 0, taken: 0 }
}
export type Mark = ReturnType<typeof newMark>

// 星や王冠は最高到達点。復習する札だけを直近の成否に応じて入れ替える。
export function book(cards: Poem[], history: Entry[]) {
  const marks = cards.map(newMark)
  updateBook(marks, history)
  return marks
}

function updateBook(marks: Mark[], history: Entry[]) {
  const byId = new Map(marks.map((mark) => [mark.card.id, mark]))
  for (let index = history.length - 1; index >= 0; index--) {
    const entry = history[index]
    if ('rounds' in entry && entry.special) continue
    if ('id' in entry) {
      const mark = byId.get(entry.id)
      if (!mark) continue
      mark.clean = entry.correct && !entry.hint ? mark.clean + 1 : 0
      if (!entry.correct) mark.misses++
      else {
        mark.stars = Math.max(mark.stars, mark.clean >= 2 ? 2 : 1)
        if (!entry.hint) mark.misses = 0
      }
      mark.review = mark.misses > 0
      continue
    }

    for (const round of entry.decider ? [...entry.rounds, entry.decider] : entry.rounds) {
      const mark = byId.get(round.id)
      if (!mark || round.skipped) continue
      const { key, timing } = mark.card
      if (round.taken && round.ms !== null) {
        mark.taken++
        mark.misses = 0
        const early = round.ms < timing.lower
        mark.stars = Math.max(mark.stars, early ? 3 : 1)
        mark.fast = early && round.ms <= timing.ends[key.length - 1] + 1500 ? mark.fast + 1 : 0
        if (mark.fast >= 3) mark.crown = true
      } else {
        mark.fast = 0
        mark.misses += round.fault ? 2 : 1
      }
      mark.review = mark.misses > 0
    }
  }
}

function priority(a: Mark, b: Mark) {
  return b.misses - a.misses || a.stars - b.stars || Number(a.crown) - Number(b.crown)
}

export function reviewIds(marks: Mark[]) {
  return marks
    .filter((mark) => mark.review)
    .sort(priority)
    .map((mark) => mark.card.id)
}

export function stats(cards: Poem[], match: Result) {
  const wins = match.rounds.filter((round) => round.taken)
  const early = wins.filter((r) =>
    cards.some((c) => c.id === r.id && r.ms !== null && r.ms < c.timing.lower),
  ).length
  const faults = match.rounds.filter((r) => r.fault).length
  const average = wins.length ? wins.reduce((sum, r) => sum + (r.ms ?? 0), 0) / wins.length : null
  return { early, faults, average, taken: wins.length }
}

export function highlights(cards: Poem[], match: Result, history: Entry[]) {
  const before = book(cards, history)
  const after = before.map((mark) => ({ ...mark }))
  updateBook(after, [match])
  const previous = battles(history).filter((m) => m.color === match.color)
  const notes: { title: string; card?: Poem }[] = []
  const crown = after.find((mark, i) => mark.crown && !before[i].crown)
  const early = after.find((mark, i) => mark.stars === 3 && before[i].stars < 3)
  const first = after.find((mark, i) => mark.taken && !before[i].taken)
  const recovered = after.find((mark, i) => !mark.review && before[i].review)
  if (crown) notes.push({ title: '得意な札に王冠がついたよ！', card: crown.card })
  if (early) notes.push({ title: '初めて上の句で取れたよ！', card: early.card })
  if (recovered) notes.push({ title: '苦手な札を取れたよ！', card: recovered.card })
  if (first) notes.push({ title: '初めて取れたよ！', card: first.card })
  if (previous.length) {
    const current = stats(cards, match)
    if (previous.every((m) => m.rounds.filter((r) => r.taken).length < current.taken))
      notes.push({ title: `自己ベスト！ ${current.taken}枚取れたよ` })
    const fewer = stats(cards, previous[0]).faults - current.faults
    if (fewer > 0) notes.push({ title: `お手つきが${fewer}回減ったよ` })
  }
  return notes
}

// 前日までの履歴から目標を決め、当日中は何度遊んでも同じ課題を追いかける。
export function daily(cards: Poem[], history: Entry[], now: number) {
  const start = jstDayStart(now)
  const tomorrow = start + DAY
  const prior: Entry[] = []
  const today: Entry[] = []
  const recent: Result[] = []
  for (const entry of history) {
    if (entry.color !== cards[0].color || ('rounds' in entry && entry.special)) continue
    const at = entry.at ?? 0
    if (at < start) {
      prior.push(entry)
      if (recent.length < 3 && 'rounds' in entry) recent.push(entry)
    } else if (at < tomorrow) today.push(entry)
  }
  const offset = new Date(now + JST_OFFSET).getUTCDate() % cards.length
  const rotated = [...cards.slice(offset), ...cards.slice(0, offset)]
  const marks = book(rotated, prior)
  const target = [...marks].sort(priority)[0].card
  updateBook(marks, today)
  const correct = new Set(today.flatMap((entry) => ('id' in entry && entry.correct ? [entry.id] : [])))
  const matches = battles(today)
  const average = recent.reduce((sum, m) => sum + stats(cards, m).early, 0) / Math.max(1, recent.length)
  const goal = Math.min(12, Math.round(average))
  const tasks = [
    { label: `${target.color}の札で1回対戦しよう`, done: matches.length > 0 },
    { label: `練習で「${target.key}」に正解しよう`, practice: true, done: correct.has(target.id) },
    goal
      ? {
          label: `1試合で上の句のうちに${goal}枚取ろう`,
          done: matches.some((m) => stats(cards, m).early >= goal),
        }
      : { label: '練習で3枚のちがう札に正解しよう', practice: true, done: correct.size >= 3 },
  ]
  const needsDifferentCards = goal === 0 && correct.size < 3
  const picks = marks
    .filter((mark) => !needsDifferentCards || !correct.has(mark.card.id))
    .sort(priority)
    .map((mark) => mark.card.id)
  const quick = [...new Set([...(tasks[1].done ? [] : [target.id]), ...picks])].slice(0, 3)
  return { tasks, quick }
}
