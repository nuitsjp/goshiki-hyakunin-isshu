import { describe, expect, it } from 'vitest'
import { advance, createGame, decide, levels, prefix, shuffle, type Game } from '../src/game'

import { poems as cards } from './fixture'
const high = () => 0.9999
const low = () => 0
const start = () => createGame(cards, 5, high)
const take = (g: Game) => decide(g, 300, g.remaining[0].id)
const cpu = (g: Game) => decide(g, g.move.at)
const next = (g: Game) => advance(g, high)

describe('配札と読み', () => {
  it('原本に触れずに20枚を毎回重複なしで配る', () => {
    const game = createGame(cards, 2, Math.random)
    expect(new Set(game.board)).toEqual(new Set(cards))
    expect(new Set(game.remaining)).toEqual(new Set(cards))
    expect(shuffle(cards, low)).not.toEqual(cards)
    expect(cards[0].id).toBe(1)
    expect(game.known.size).toBe(8)
    expect(levels).toHaveLength(5)
  })

  it('「おく」が読まれれば「おも」は一音で取れる', () => {
    const list = ['おも', 'おく', 'あさ'].map((key) => ({ ...cards[0], key }))
    expect(prefix(list)).toBe('おも')
    expect(prefix([list[0], list[2]])).toBe('お')
    expect(prefix([list[0]])).toBe('お')
  })

  it('名人でも決まり字の音が終わるまで待ち、相手陣では少し遅くなる', () => {
    const game = start()
    expect(game.move.at).toBeGreaterThanOrEqual(500)
    expect(game.move.at).toBeLessThanOrEqual(1000)
    expect(game.move.id).toBe(1)
    let later = game
    for (let i = 0; i < 10; i++) later = next(take(later))
    expect(later.move.at).toBeGreaterThan(game.move.at)
  })

  it('覚えていない札は下の句を聞いてから探す', () => {
    let game = createGame(cards, 1, high)
    for (let i = 0; i < 4; i++) game = next(take(game))
    expect(game.move.at).toBeGreaterThan(3500)
    expect(game.move.at).toBeLessThan(7000)
  })

  it('コンピューターも似た歌でお手つきをする', () => {
    const similar = cards.map((item, i) => (i < 3 ? { ...item, key: `お${item.key}` } : item))
    const game = createGame(similar, 2, low)
    expect(game.move.id).not.toBe(game.remaining[0].id)
    expect(cpu(game).wrong.cpu).toBe(game.move.id)
    expect(decide(cpu(game), 6200, game.remaining[0].id).player).toBe(1)
  })
})

describe('一首ごとの判定', () => {
  it('先に触れた側だけに加点し、タイマー通知が遅れても時刻順に判定する', () => {
    const game = start()
    expect(decide(game, -1, 1)).toBe(game)
    expect(decide(game, 200)).toBe(game)
    expect(take(game)).toMatchObject({ player: 1, cpu: 0, taken: 'player' })
    expect(cpu(take(game))).toEqual(take(game))
    expect(decide(game, game.move.at + 1, 1)).toMatchObject({ cpu: 1, player: 0 })
    expect(decide(game, game.move.at, 1).player).toBe(1)
    expect(next(take(game)).rounds[0]).toEqual({ id: 1, taken: true, ms: 300, fault: false })
  })

  it('0枚でお手つきすると取り直せず、次の1首だけ休む', () => {
    const miss = decide(start(), 120, 5)
    expect(take(miss)).toBe(miss)
    const rest = next(cpu(miss))
    expect(rest.rounds[0]).toEqual({ id: 1, taken: false, ms: null, fault: true })
    expect(rest.skip.player).toBe(true)
    expect(take(rest)).toBe(rest)
    expect(take(next(cpu(rest))).player).toBe(1)
  })

  it('両者のお手つきで場に出た札は一度に1枚ずつ渡す', () => {
    const game = next(cpu(next(take(start()))))
    const missed = decide({ ...game, move: { id: 6, at: 900 } }, 200, 5)
    expect(missed).toMatchObject({ player: 0, cpu: 1, pot: 1 })
    const both = cpu(missed)
    expect(both).toMatchObject({ player: 0, cpu: 0, pot: 2, taken: null })
    expect(take(next(both))).toMatchObject({ player: 2, pot: 1 })
    expect(cpu(next(take(next(both))))).toMatchObject({ cpu: 2, pot: 0 })
  })

  it('休み中の相手の代わりに時間切れ後に取ることはできない', () => {
    const game = next(decide({ ...start(), move: { id: 4, at: 600 } }, 600))
    expect(game.skip.cpu).toBe(true)
    expect(decide(game, 7001, 2).taken).toBeNull()
  })
})

describe('勝敗', () => {
  it('17首まで勝負し、3枚を残す', () => {
    let game = start()
    for (let i = 0; i < 17; i++) {
      expect(game.winner).toBeNull()
      game = next(take(game))
    }
    expect(game).toMatchObject({ winner: 'player', player: 17, cpu: 0 })
    expect(game.remaining).toHaveLength(3)
    game = start()
    for (let i = 0; i < 17; i++) game = next(cpu(game))
    expect(game.winner).toBe('cpu')
  })

  it('同点なら決定戦を行い、その札は得点に含めない', () => {
    let game = start()
    for (let i = 0; i < 8; i++) game = next(cpu(next(take(game))))
    const tied = next({ ...game, skip: { player: true, cpu: true } })
    expect(tied).toMatchObject({ winner: null, player: 8, cpu: 8 })
    expect(next(take(tied))).toMatchObject({ winner: 'player', player: 8, cpu: 8 })
    expect(next(cpu(tied))).toMatchObject({ winner: 'cpu', player: 8, cpu: 8 })
    const retry = next(tied)
    expect(retry.remaining).toHaveLength(3)
    expect(retry.winner).toBeNull()
  })
})
