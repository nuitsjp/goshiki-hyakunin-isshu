import assert from 'node:assert/strict'
import test from 'node:test'

import { loadCards, runSimulation, summarizePhase } from './balance.mjs'

test('実データは五色20枚ずつの100首を読み込む', () => {
  const cards = loadCards()
  assert.equal(cards.length, 100)
  assert.deepEqual(
    Object.fromEntries(
      [...new Set(cards.map((card) => card.color))].map((color) => [
        color,
        cards.filter((card) => card.color === color).length,
      ]),
    ),
    { 青: 20, ピンク: 20, 黄: 20, 緑: 20, オレンジ: 20 },
  )
  assert.ok(cards.every((card) => card.timing.ends.length > 0))
})

test('同じ種と設定なら履歴と測定値が再現する', () => {
  const recommend = (_cards, history) => (history.length % 5) + 1
  const options = {
    seed: 12345,
    playersPerType: 1,
    gamesPerPlayer: 4,
    recommend,
  }
  const first = runSimulation(options)
  const second = runSimulation(options)
  assert.deepEqual(second, first)
  assert.equal(first.games.length, 5 * 4)
  assert.equal(first.games[0].result.automatic, true)
  assert.equal(first.games[0].result.at, 1)
  assert.equal(first.games[0].historyLength, 1)
  for (const [index, game] of first.games.entries()) {
    assert.equal(game.historyLength, (index % 4) + 1)
    assert.equal(game.result.level, (index % 4) + 1)
  }
})

test('序盤・後半の勝率、中央値、3枚差以内率、平均レベルを集計する', () => {
  const results = [
    { won: true, player: 10, cpu: 7, level: 2 },
    { won: false, player: 5, cpu: 10, level: 3 },
    { won: true, player: 9, cpu: 8, level: 4 },
    { won: false, player: 9, cpu: 10, level: 5 },
  ]
  assert.deepEqual(summarizePhase(results), {
    games: 4,
    winRate: 0.5,
    medianScoreDiff: 2,
    closeRate: 0.75,
    averageLevel: 3.5,
  })
})

test('初心者は読み上げが終わった後に札を探して取れる', () => {
  const games = runSimulation({
    seed: 21,
    playersPerType: 1,
    gamesPerPlayer: 4,
    recommend: () => 1,
  }).games.slice(0, 4)
  const cards = loadCards()
  assert.ok(games.some((g) => g.result.rounds.some((r) => r.taken && r.ms > cards[r.id - 1].timing.duration)))
})

test('仮想プレイヤー5種類すべてで後半の勝率と点差が目標に収まる', () => {
  const { rows } = runSimulation({ seed: 20261212, playersPerType: 100, gamesPerPlayer: 60 })
  for (const { name, late } of rows) {
    assert.ok(late.winRate >= 0.55 && late.winRate <= 0.6, `${name}の勝率は${late.winRate}`)
    assert.ok(late.medianScoreDiff <= 3, `${name}の点差の中央値は${late.medianScoreDiff}枚`)
  }
})
