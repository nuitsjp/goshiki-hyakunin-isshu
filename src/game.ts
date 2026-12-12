export const colors = ['青', 'ピンク', '黄', '緑', 'オレンジ'] as const
export type Color = (typeof colors)[number]

export type Poem = {
  id: number
  color: Color
  key: string
  upper: string
  lower: string
  timing: { ends: number[]; lower: number; duration: number }
}

export const levels = [
  { name: 'はじめて', min: 3000, max: 5000, mistake: 0.2 },
  { name: 'かけだし', min: 2000, max: 3500, mistake: 0.14 },
  { name: 'ふつう', min: 1200, max: 2500, mistake: 0.09 },
  { name: 'つよい', min: 700, max: 1500, mistake: 0.04 },
  { name: '名人', min: 300, max: 800, mistake: 0 },
]
export const regulation = 17
type Side = 'player' | 'cpu'
type Random = () => number

export type Game = {
  board: Poem[]
  remaining: Poem[]
  level: number
  known: Set<number>
  move: { at: number; id: number }
  player: number
  cpu: number
  pot: number
  skip: Record<Side, boolean>
  rest: Partial<Record<Side, boolean>>
  wrong: Partial<Record<Side, number>>
  taken: Side | null
  time: number | null
  rounds: { id: number; taken: boolean; fault: boolean; ms: number | null }[]
  winner: Side | null
}

export function shuffle<T>(items: T[], random: Random = Math.random) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

// 読まれた札を除外し、残りの歌を区別できる最短の読みを求める。
export function prefix([target, ...others]: Poem[]) {
  let length = 1
  while (length < target.key.length && others.some((p) => p.key.startsWith(target.key.slice(0, length)))) {
    length++
  }
  return target.key.slice(0, length)
}

function plan(game: Pick<Game, 'level' | 'known' | 'remaining' | 'board'>, random: Random) {
  const { level, remaining, board, known } = game
  const target = remaining[0]
  const { min, max, mistake } = levels[level - 1]
  const key = level >= 4 ? prefix(remaining) : target.key
  const heard = known.has(target.id) ? target.timing.ends[key.length - 1] : target.timing.lower
  const delay = min + random() * (max - min)
  const reach = board.indexOf(target) >= 10 ? 120 : 0
  const at = Math.round(Math.min(heard + delay + reach, target.timing.duration - 350))
  const similar = remaining.slice(1).filter((p) => p.key[0] === target.key[0])
  const miss = similar.length > 0 && random() < mistake
  return { at, id: miss ? similar[Math.floor(random() * similar.length)].id : target.id }
}

export function createGame(cards: Poem[], level: number, random: Random = Math.random): Game {
  const setup = {
    level,
    board: shuffle(cards, random),
    remaining: shuffle(cards, random),
    known: new Set(
      shuffle(cards, random)
        .slice(0, level * 4)
        .map((p) => p.id),
    ),
  }
  return {
    ...setup,
    move: plan(setup, random),
    player: 0,
    cpu: 0,
    pot: 0,
    skip: { player: false, cpu: false },
    rest: {},
    wrong: {},
    taken: null,
    time: null,
    rounds: [],
    winner: null,
  }
}

function touch(game: Game, side: Side, id: number, ms: number): Game {
  if (game.taken || game.skip[side] || game.wrong[side]) return game
  const decider = game.rounds.length === regulation
  if (id !== game.remaining[0].id) {
    const penalty = !decider && game[side] > 0 ? 1 : 0
    return {
      ...game,
      wrong: { ...game.wrong, [side]: id },
      rest: { ...game.rest, [side]: !decider && penalty === 0 },
      [side]: game[side] - penalty,
      pot: game.pot + penalty,
    }
  }
  const bonus = Math.min(1, game.pot)
  const score = decider ? {} : { [side]: game[side] + 1 + bonus, pot: game.pot - bonus }
  return { ...game, ...score, taken: side, time: Math.round(ms) }
}

// 描画が遅れたときにも、音声の再生位置で両者の先後を決める。
export function decide(game: Game, ms: number, selected?: number) {
  if (ms < 0 || game.winner || game.taken) return game
  const { at, id } = game.move
  let state = ms > at ? touch(game, 'cpu', id, at) : game
  if (selected && ms < game.remaining[0].timing.duration) {
    state = touch(state, 'player', selected, ms)
  }
  return ms === at ? touch(state, 'cpu', id, at) : state
}

export function advance(game: Game, random: Random = Math.random): Game {
  const { rounds, taken, wrong, remaining, player, cpu } = game
  const decider = rounds.length === regulation
  if (decider && taken) return { ...game, winner: taken }
  const round = {
    id: remaining[0].id,
    taken: taken === 'player',
    fault: !!wrong.player,
    ms: taken === 'player' ? game.time : null,
  }
  const history = decider ? rounds : [...rounds, round]
  if (history.length === regulation && player !== cpu) {
    return {
      ...game,
      rounds: history,
      remaining: remaining.slice(1),
      winner: player > cpu ? 'player' : 'cpu',
    }
  }
  const next = {
    ...game,
    remaining: decider ? [...remaining.slice(1), remaining[0]] : remaining.slice(1),
    rounds: history,
    taken: null,
    time: null,
    wrong: {},
    rest: {},
    skip: { player: !!game.rest.player, cpu: !!game.rest.cpu },
  }
  return { ...next, move: plan(next, random) }
}
