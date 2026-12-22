import { readFileSync } from 'node:fs'
import { advance, createGame, decide, shuffle } from '../src/game.ts'
import { recommend as suggested } from '../src/recommend.ts'

// 仮想プレイヤーの覚えた枚数、決まり字後の時間、下の句後の時間、お手つき率。
const profiles = [
  ['初心者', 0, [3000, 5000], [3000, 5000], 0.05],
  ['初級', 5, [1800, 3000], [2300, 3600], 0.04],
  ['中級', 10, [1200, 2100], [1700, 2600], 0.03],
  ['中上級', 15, [900, 1600], [1200, 1900], 0.02],
  ['上級', 18, [700, 1400], [900, 1500], 0.015],
]

export function loadCards() {
  const read = (name) => readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8')
  const readings = JSON.parse(read('readings.json'))
  const timings = JSON.parse(read('timing.json'))
  return read('hyakunin_isshu_with_ruby.csv')
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line, i) => {
      const [color, , , , lower, , key] = line.split(',')
      const upper = readings[i][0]
      return { id: i + 1, color, upper, lower, key: upper.slice(0, key.length), timing: timings[i] }
    })
}

function randomSource(seed) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 0x100000000
  }
}

function play(cards, level, memory, profile, random) {
  let game = createGame(cards, level, random)
  for (let i = 0; !game.winner; i++) {
    if (i >= 100) throw Error('決定戦が終わりません')
    const { id, key, timing } = game.remaining[0]
    const known = memory.has(id)
    const base = known ? timing.ends[key.length - 1] : timing.lower
    const [min, max] = known ? profile[2] : profile[3]
    const when = Math.round(base + min + random() * (max - min))
    const selected = random() < profile[4] ? game.remaining[1].id : id
    const state = decide(game, when, selected)
    game = advance(decide(state, Math.max(when, game.move.at + 1)), random)
  }
  return {
    color: cards[0].color,
    level,
    automatic: true,
    won: game.winner === 'player',
    player: game.player,
    cpu: game.cpu,
    rounds: game.rounds,
    decider: game.decider,
  }
}

export function summarizePhase(results) {
  const n = results.length
  const gaps = results.map((r) => Math.abs(r.player - r.cpu)).sort((a, b) => a - b)
  return {
    games: n,
    winRate: results.filter((r) => r.won).length / n,
    medianScoreDiff: (gaps[Math.floor((n - 1) / 2)] + gaps[Math.floor(n / 2)]) / 2,
    closeRate: gaps.filter((d) => d <= 3).length / n,
    averageLevel: results.reduce((sum, r) => sum + r.level, 0) / n,
  }
}

// 1人につき得意な札と色を固定。全員が独立した履歴でLv.1から対戦を始める。
export function runSimulation({
  seed = 20261212,
  playersPerType = 25,
  gamesPerPlayer = 60,
  recommend = suggested,
} = {}) {
  const groups = Object.values(Object.groupBy(loadCards(), (card) => card.color))
  const games = []
  const rows = []
  for (const [index, profile] of profiles.entries()) {
    const early = [],
      late = []
    for (let i = 0; i < playersPerType; i++) {
      const random = randomSource(seed + index * 1000000 + i)
      const cards = groups[i % groups.length]
      const memory = new Set(
        shuffle(cards, random)
          .slice(0, profile[1])
          .map((card) => card.id),
      )
      const history = []
      for (let n = 1; n <= gamesPerPlayer; n++) {
        const level = recommend(cards, history)
        const result = { ...play(cards, level, memory, profile, random), at: n }
        history.unshift(result)
        games.push({ profile: profile[0], result, historyLength: n })
        ;(n <= gamesPerPlayer / 2 ? early : late).push(result)
      }
    }
    rows.push({ name: profile[0], early: summarizePhase(early), late: summarizePhase(late) })
  }
  return { games, rows }
}

if (import.meta.main) {
  const [count = '25', length = '60', seed = '20261212'] = process.argv.slice(2)
  const { rows } = runSimulation({
    playersPerType: Number(count),
    gamesPerPlayer: Number(length),
    seed: Number(seed),
  })
  console.log('模擬対戦（仮想プレイヤー）　前半と後半の勝率、絶対点差の中央値、3枚差以内の割合、平均レベル')
  const percent = (n) => `${(n * 100).toFixed(1)}%`
  const format = (r) =>
    [percent(r.winRate), `${r.medianScoreDiff}枚`, percent(r.closeRate), r.averageLevel.toFixed(1)].join(
      ' / ',
    )
  for (const row of rows) console.log(row.name, format(row.early), '　', format(row.late))
}
