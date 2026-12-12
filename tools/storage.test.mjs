import assert from 'node:assert/strict'
import test from 'node:test'

import { buildDataset, formatReport, measureStorage, nonceFor } from './storage.mjs'

const DAY = 24 * 60 * 60 * 1000
const MINUTE = 60 * 1000

test('同じテーブルにまとめたJSONを含む4方式で行数と全件の復元を検証する', () => {
  const report = measureStorage({
    players: 2,
    days: 2,
    answersPerDay: 5,
    answerBatches: [2, 2, 1],
    gamesPerDay: 2,
    seed: 12345,
  })

  assert.equal(report.originalEntries, 2 * 2 * (5 + 2))
  assert.deepEqual(
    report.modes.map((mode) => mode.name),
    ['バイナリ・まとめて', 'バイナリ・1件ずつ', '文字列IDとJSON・1件ずつ', 'JSON・まとめて'],
  )
  assert.equal(report.modes[0].rows, 2 * 2 * (3 + 2))
  assert.equal(report.modes[1].rows, report.originalEntries)
  assert.equal(report.modes[2].rows, report.originalEntries)
  assert.equal(report.modes[3].rows, report.modes[0].rows)
  assert.deepEqual(report.modes[3].parents, report.modes[0].parents)
  assert.ok(report.modes.every((mode) => mode.roundTrip && mode.parents && mode.idsValid))
})

test('各方式の実測値と換算値を日本語で出力する', () => {
  const report = measureStorage({
    players: 1,
    days: 1,
    answersPerDay: 5,
    answerBatches: [2, 2, 1],
    gamesPerDay: 1,
    seed: 7,
  })
  const output = formatReport(report)

  assert.match(output, /実測/)
  assert.match(output, /1年換算/)
  assert.match(output, /500MB/)
  assert.match(output, /全件の復元を確認しました/)
})

test('2026年11月1日から練習、5試合、翌日へ時刻と順序を進める', () => {
  const dataset = buildDataset({
    players: 2,
    days: 2,
    answersPerDay: 5,
    answerBatches: [2, 2, 1],
    gamesPerDay: 5,
    seed: 99,
  })
  const start = Date.UTC(2026, 10, 1)
  const firstDay = dataset.users[0].days[0].entries
  const secondDay = dataset.users[0].days[1].entries

  // 15秒休むと端末が送信を始める。まとめて送信できる練習の速さに合わせる。
  assert.equal(firstDay[0].at, start + 6000)
  assert.equal(firstDay[4].at, start + 5 * 6000)
  assert.equal(firstDay[5].at, start + 5 * 6000 + 4 * MINUTE)
  assert.equal(firstDay[9].at, start + 5 * 6000 + 20 * MINUTE)
  assert.equal(secondDay[0].at, start + DAY + 6000)
  assert.ok(firstDay.at(-1).at < secondDay[0].at)
})

test('nonceは同じ入力で再現する16バイトのSHA-256断片である', () => {
  const first = nonceFor('player', 'day:0:row:0')
  const same = nonceFor('player', 'day:0:row:0')
  const next = nonceFor('player', 'day:0:row:1')

  assert.equal(first.byteLength, 16)
  assert.deepEqual(first, same)
  assert.notDeepEqual(first, next)
})

test('SQLiteへの保存は日ごとにプレイヤーを進める', () => {
  const report = measureStorage({
    players: 2,
    days: 2,
    answersPerDay: 5,
    answerBatches: [2, 2, 1],
    gamesPerDay: 2,
    seed: 123,
  })
  const packedPlayers = report.modes[0].insertedPlayers
  const legacyPlayers = report.modes[2].insertedPlayers

  assert.equal(new Set(packedPlayers.slice(0, 5)).size, 1)
  assert.notEqual(packedPlayers[0], packedPlayers[5])
  assert.equal(packedPlayers[0], packedPlayers[10])
  assert.equal(new Set(legacyPlayers.slice(0, 7)).size, 1)
  assert.notEqual(legacyPlayers[0], legacyPlayers[7])
  assert.equal(legacyPlayers[0], legacyPlayers[14])
})
