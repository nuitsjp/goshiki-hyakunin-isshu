import { rival, regulation, type Poem } from './game.ts'
import type { Answer, Entry, Result } from './records'

// 同じ札だけを繰り返しても、20枚を覚えたとはみなさない。
function practiceChange(recent: Map<number, Answer[]>, cards: Record<number, Poem>) {
  let points = 0
  for (const [id, [last, previous]] of recent) {
    if (!last.correct) points--
    else if (!last.hint) {
      if (last.ms < cards[id].timing.lower) points++
      if (previous?.correct && !previous.hint) points++
    }
  }
  return Math.trunc(points / 6)
}

// 圧勝が続いたら直近2試合の取得時刻を使い、合わせて17枚以上取れそうな相手を探す。
// 相手が札を覚えている確率と、反応時間の範囲から、各札で先に取れる確率を求める。
function placement(cards: Record<number, Poem>, last: Result, second: Result) {
  const taken = [...last.rounds, ...second.rounds].filter((r) => r.taken)
  for (let level = Math.min(90, last.level + 25); level > last.level; level--) {
    const { known, min, max } = rival(level)
    const memory = known / 20
    let expected = 0
    for (const { id, ms } of taken) {
      const { key, timing } = cards[id]
      const chance = (heard: number) => Math.min(1, Math.max(0, (heard + max - Number(ms)) / (max - min)))
      expected += memory * chance(timing.ends[key.length - 1]) + (1 - memory) * chance(timing.lower)
    }
    if (expected >= regulation) return level - last.level
  }
  return 0
}

function battleChange(matches: Result[], cards: Record<number, Poem>) {
  const [last, second, third] = matches
  const difference = Math.abs(last.player - last.cpu)
  const step = Math.min(5, Math.floor(difference / 3) + 1)
  const early = last.rounds.filter((r) => r.taken && r.ms !== null && r.ms < cards[r.id].timing.lower).length
  // 下の句から探す段階では、小さな反応時間の差でも勝敗が逆転しやすい。
  if (second && last.level <= 15 && early === 0) return last.won ? 1 : second.won ? -1 : -2
  if (last.won) {
    if (!second) return step + Number(early >= 10)
    const streak = second.won && third?.won === true
    const normal = streak && difference >= 5 ? step + 2 : Math.max(1, step - 1) + Number(streak)
    if (difference >= 7 && second.player - second.cpu >= 7)
      return Math.max(normal, placement(cards, last, second))
    return normal
  }
  const losing = matches.length === 5 && matches.filter((m) => m.won).length <= 2
  const faults = last.rounds.filter((r) => r.fault).length
  return -(difference < 3 ? 0 : step) - Number(second?.won === false) - Number(losing) - Number(faults >= 3)
}

// 履歴は新しい順。手動で相手を変えても、おまかせでの歩みは残す。
export function recommend(cards: Poem[], history: Entry[]) {
  const byId = Object.fromEntries(cards.map((card) => [card.id, card]))
  const matches: Result[] = []
  const answers = new Map<number, Answer[]>()
  let remainingAnswers = cards.length * 2
  let initial = 1
  for (const item of history) {
    if (item.color !== cards[0].color) continue
    if ('rounds' in item) {
      if (item.special) continue
      if (item.automatic) matches.push(item)
      if (matches.length === 5) break
      if (item.automatic === undefined && item.won) {
        // 以前の5段階の試合では、勝てたときの獲得枚数を控えめな初期値に使う。
        initial = Math.max(initial, (item.player - 8) * 2)
      }
    } else if (!item.play && !matches.length && remainingAnswers > 0) {
      const recent = answers.get(item.id) ?? []
      if (recent.length === 2) continue
      recent.push(item)
      answers.set(item.id, recent)
      remainingAnswers--
    }
  }
  const base = matches.length ? matches[0].level + battleChange(matches, byId) : initial
  const bonus = Math.min(3, practiceChange(answers, byId))
  return Math.max(1, Math.min(100, base + bonus))
}
