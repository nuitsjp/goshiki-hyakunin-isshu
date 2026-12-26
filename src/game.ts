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

const rivalAnchors = [
  { level: 1, known: 0, min: 4000, max: 6000 },
  { level: 10, known: 2, min: 3200, max: 5000 },
  { level: 25, known: 5, min: 2300, max: 3800 },
  { level: 50, known: 10, min: 1500, max: 2800 },
  { level: 75, known: 15, min: 850, max: 1600 },
  { level: 90, known: 20, min: 500, max: 1100 },
  { level: 100, known: 20, min: 300, max: 800 },
]

export function rival(level: number) {
  const value = Math.max(1, Math.min(100, level))
  const upperIndex = rivalAnchors.findIndex((anchor) => anchor.level >= value)
  const upper = rivalAnchors[upperIndex]
  const lower = rivalAnchors[Math.max(0, upperIndex - 1)]
  const ratio = upper.level === lower.level ? 0 : (value - lower.level) / (upper.level - lower.level)
  const interpolate = (key: keyof typeof upper) => Math.round(lower[key] + (upper[key] - lower[key]) * ratio)
  return {
    known: interpolate('known'),
    min: interpolate('min'),
    max: interpolate('max'),
    mistake: (0.2 * (100 - value)) / 99,
  }
}

export const regulation = 17
type Side = 'player' | 'cpu'
type Random = () => number

export type Round = {
  id: number
  taken: boolean
  fault: boolean
  ms: number | null
  skipped?: boolean
}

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
  rounds: Round[]
  decider?: Round
  replay?: Round[]
  winner: Side | 'draw' | null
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

function plan(game: Pick<Game, 'level' | 'known' | 'remaining' | 'board' | 'replay'>, random: Random) {
  const { level, remaining, board, known } = game
  const target = remaining[0]
  const { min, max, mistake } = rival(level)
  if (game.replay) {
    const record = game.replay[board.length - remaining.length]
    return { at: record.ms ?? 0, id: record.taken ? target.id : 0 }
  }
  const key = level === 100 ? prefix(remaining) : target.key
  const heard = known.has(target.id) ? target.timing.ends[key.length - 1] : target.timing.lower
  const delay = min + random() * (max - min)
  const reach = board.indexOf(target) >= 10 ? 120 : 0
  const at = Math.round(heard + delay + reach)
  const similar = remaining.slice(1).filter((p) => p.key[0] === target.key[0])
  const miss = similar.length > 0 && random() < mistake
  return { at, id: miss ? similar[Math.floor(random() * similar.length)].id : target.id }
}

export function createGame(
  cards: Poem[],
  level: number,
  random: Random = Math.random,
  replay?: Round[],
  order?: Poem[],
): Game {
  const byId = replay && Object.fromEntries(cards.map((p) => [p.id, p]))
  const setup = {
    replay,
    level,
    board: shuffle(cards, random),
    remaining:
      replay && byId
        ? [...replay.map((r) => byId[r.id]), ...cards.filter((c) => !replay.some((r) => r.id === c.id))]
        : order ?? shuffle(cards, random),
    known: new Set(
      shuffle(cards, random)
        .slice(0, rival(level).known)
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
  let state = id && ms > at ? touch(game, 'cpu', id, at) : game
  if (selected !== undefined && ms < timeoutAt(game)) {
    state = touch(state, 'player', selected, ms)
  }
  // タイマー通知の直後にも同じ音声時刻の入力が届く。時刻が進むまでは同着を優先する。
  return id && selected !== undefined && ms === at ? touch(state, 'cpu', id, at) : state
}

export function timeoutAt(game: Game): number {
  const duration = game.remaining[0].timing.duration
  return Math.max(duration, game.move.at + 1000)
}

export function finishAt(game: Game): number {
  const duration = game.remaining[0].timing.duration
  if (game.taken) return Math.max(duration, game.time ?? 0) + 450
  return timeoutAt(game) + 1400
}

export function advance(game: Game, random: Random = Math.random): Game {
  const { rounds, taken, wrong, remaining, player, cpu } = game
  const decider = rounds.length === regulation
  const round: Round = {
    id: remaining[0].id,
    taken: taken === 'player',
    fault: !!wrong.player,
    ms: taken === 'player' ? game.time : null,
    ...(game.skip.player ? { skipped: true } : {}),
  }
  if (decider && taken) return { ...game, winner: taken, decider: round }
  const history = decider ? rounds : [...rounds, round]
  if (history.length === regulation && (player !== cpu || game.replay)) {
    return {
      ...game,
      rounds: history,
      remaining: remaining.slice(1),
      winner: player === cpu ? 'draw' : player > cpu ? 'player' : 'cpu',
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
