import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

import { loadCards, runSimulation } from './balance.mjs'
import { pack, unpack } from '../src/packed.ts'

const DAY = 24 * 60 * 60 * 1000
const MINUTE = 60 * 1000
const QUESTION = 6000
const START_AT = Date.UTC(2026, 10, 1)
const PROFILE_COUNT = 5
const YEAR_DAYS = 365
const LIMIT_BYTES = 500_000_000
const DEFAULTS = {
  players: 100,
  days: 30,
  answersPerDay: 50,
  answerBatches: [20, 20, 10],
  gamesPerDay: 5,
  seed: 20261212,
}

function integer(value, name, minimum = 1) {
  if (!Number.isInteger(value) || value < minimum)
    throw new RangeError(`${name}は${minimum}以上の整数が必要です`)
  return value
}

function uuid(value) {
  const bytes = typeof value === 'number' ? nonceFor('id', value) : value
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const normalized = bytes.toString('hex')
  return [
    normalized.slice(0, 8),
    normalized.slice(8, 12),
    normalized.slice(12, 16),
    normalized.slice(16, 20),
    normalized.slice(20),
  ].join('-')
}

export function nonceFor(player, row) {
  return createHash('sha256').update(`${player}:${row}`).digest().subarray(0, 16)
}

function migrations() {
  const read = (name) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8')
  return [read('0001_family.sql'), read('0002_history.sql')]
}

function configOf(options) {
  const config = { ...DEFAULTS, ...options }
  config.players = integer(config.players, 'players')
  config.days = integer(config.days, 'days')
  config.answersPerDay = integer(config.answersPerDay, 'answersPerDay')
  config.gamesPerDay = integer(config.gamesPerDay, 'gamesPerDay')
  config.answerBatches = [...config.answerBatches]
  if (!config.answerBatches.every((size) => Number.isInteger(size) && size > 0)) {
    throw new RangeError('answerBatchesは正の整数の配列が必要です')
  }
  if (config.answerBatches.reduce((sum, size) => sum + size, 0) !== config.answersPerDay) {
    throw new RangeError('answerBatchesの合計はanswersPerDayと一致させてください')
  }
  return config
}

function answersFor({ color, cards, day, count }) {
  const base = START_AT + day * DAY
  return Array.from({ length: count }, (_, index) => ({
    color,
    id: cards[index % cards.length].id,
    correct: index % 3 !== 0,
    hint: index % 7 === 0,
    ms: 500 + index,
    at: base + (index + 1) * QUESTION,
  }))
}

function answerGroups(answers, sizes) {
  const groups = []
  let start = 0
  for (const size of sizes) {
    groups.push(answers.slice(start, start + size))
    start += size
  }
  return groups
}

export function buildDataset(options) {
  const config = configOf(options)
  const playersPerType = Math.ceil(config.players / PROFILE_COUNT)
  const gamesPerPlayer = config.days * config.gamesPerDay
  const simulation = runSimulation({
    seed: config.seed,
    playersPerType,
    gamesPerPlayer,
  })
  const cardsByColor = Map.groupBy(loadCards(), (card) => card.color)
  const users = []
  const block = playersPerType * gamesPerPlayer

  for (let player = 0; player < config.players; player += 1) {
    const profile = Math.floor(player / playersPerType)
    const local = player % playersPerType
    const offset = profile * block + local * gamesPerPlayer
    const games = simulation.games.slice(offset, offset + gamesPerPlayer).map(({ result }) => result)
    if (games.length !== gamesPerPlayer) throw new Error('模擬対戦の件数が不足しています')
    const color = games[0].color
    const cards = cardsByColor.get(color)
    if (!cards) throw new Error('模擬対戦の色に対応する札がありません')

    const days = Array.from({ length: config.days }, (_, day) => {
      const answers = answersFor({ color, cards, day, count: config.answersPerDay })
      const matches = games
        .slice(day * config.gamesPerDay, (day + 1) * config.gamesPerDay)
        .map((result, index) => ({
          ...JSON.parse(JSON.stringify(result)),
          at: answers.at(-1).at + (index + 1) * 4 * MINUTE,
        }))
      return { answers, matches, entries: [...answers, ...matches] }
    })
    users.push({
      id: uuid(player + 1),
      playerUuid: uuid(100_000 + player),
      name: `利用者${player + 1}`,
      color,
      days,
      entries: days.flatMap((day) => day.entries),
    })
  }
  return { config, users }
}

function createHistoryDatabase(users) {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  for (const migration of migrations()) db.exec(migration)

  const insertUser = db.prepare(
    'INSERT INTO "user" (id,name,email,emailVerified,createdAt,updatedAt) VALUES (?,?,?,?,?,?)',
  )
  const insertPlayer = db.prepare('INSERT INTO players (owner,name,avatar) VALUES (?,?,?)')
  const players = new Map()
  for (const [index, user] of users.entries()) {
    insertUser.run(user.id, user.name, `${user.id}@example.test`, 0, 1_700_000_000_000, 1_700_000_000_000)
    const result = insertPlayer.run(user.id, user.name, index % 6)
    players.set(user.id, Number(result.lastInsertRowid))
  }
  return { db, players }
}

function parentCounts(db) {
  const users = Number(db.prepare('SELECT count(*) AS count FROM "user"').get().count)
  const players = Number(db.prepare('SELECT count(*) AS count FROM players').get().count)
  return { users, players }
}

function pageBytes(db) {
  const pageSize = Number(db.prepare('PRAGMA page_size').get().page_size)
  const pageCount = Number(db.prepare('PRAGMA page_count').get().page_count)
  return { pageSize, pageCount, bytes: pageSize * pageCount }
}

function measuredRows(users, config, { single = false, json = false } = {}) {
  const { db, players } = createHistoryDatabase(users)
  const insert = db.prepare('INSERT INTO history (player,nonce,data) VALUES (?,?,?)')
  let row = 0
  const insertedPlayers = []
  for (let dayIndex = 0; dayIndex < config.days; dayIndex += 1) {
    for (const user of users) {
      const player = players.get(user.id)
      const day = user.days[dayIndex]
      const groups = single
        ? day.entries.map((entry) => [entry])
        : answerGroups(day.answers, config.answerBatches)
      if (!single) groups.push(...day.matches.map((entry) => [entry]))
      for (const [groupIndex, entries] of groups.entries()) {
        row += 1
        const data = json ? JSON.stringify(entries) : pack(entries)
        insert.run(player, nonceFor(user.playerUuid, `${dayIndex}:${groupIndex}`), data)
        insertedPlayers.push(user.playerUuid)
      }
    }
  }

  const byPlayer = new Map()
  for (const item of db.prepare('SELECT player,data FROM history ORDER BY player,seq').all()) {
    const entries = byPlayer.get(item.player) ?? []
    entries.push(...(json ? JSON.parse(item.data) : unpack(item.data)))
    byPlayer.set(item.player, entries)
  }
  const actual = users.flatMap((user) => byPlayer.get(players.get(user.id)) ?? [])
  const metrics = { ...pageBytes(db), rows: row, parents: parentCounts(db), insertedPlayers, actual }
  db.close()
  return metrics
}

function payloadWithoutAt(entry) {
  const { at, ...payload } = entry
  return { at: at ?? 0, payload: JSON.stringify(payload) }
}

function legacyRows(users) {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE entries(
      seq INTEGER PRIMARY KEY,
      uid TEXT UNIQUE NOT NULL,
      player TEXT NOT NULL,
      at INTEGER NOT NULL,
      payload TEXT NOT NULL
    );
    CREATE INDEX byplayer ON entries(player,seq);
  `)
  const insert = db.prepare('INSERT INTO entries (uid,player,at,payload) VALUES (?,?,?,?)')
  let row = 0
  const insertedPlayers = []
  const days = users[0]?.days.length ?? 0
  for (let dayIndex = 0; dayIndex < days; dayIndex += 1) {
    for (const user of users) {
      for (const [i, entry] of user.days[dayIndex].entries.entries()) {
        row += 1
        const { at, payload } = payloadWithoutAt(entry)
        insert.run(uuid(nonceFor(user.playerUuid, `${dayIndex}:${i}`)), user.playerUuid, at, payload)
        insertedPlayers.push(user.playerUuid)
      }
    }
  }

  const actualByPlayer = new Map()
  let idsValid = true
  let payloadAtOmitted = true
  for (const item of db.prepare('SELECT uid,player,at,payload FROM entries ORDER BY player,seq').all()) {
    idsValid &&= item.uid.length === 36 && item.player.length === 36
    const payload = JSON.parse(item.payload)
    payloadAtOmitted &&= !Object.hasOwn(payload, 'at')
    payload.at = item.at
    const entries = actualByPlayer.get(item.player) ?? []
    entries.push(payload)
    actualByPlayer.set(item.player, entries)
  }
  const actual = users.flatMap((user) => actualByPlayer.get(user.playerUuid) ?? [])
  const metrics = {
    ...pageBytes(db),
    rows: row,
    parents: { users: 0, players: 0 },
    insertedPlayers,
    idsValid,
    payloadAtOmitted,
    actual,
  }
  db.close()
  return metrics
}

function mode(name, metrics, users, config) {
  const annualBytes = (metrics.bytes * YEAR_DAYS) / config.days
  return {
    name,
    bytes: metrics.bytes,
    pageSize: metrics.pageSize,
    pageCount: metrics.pageCount,
    rows: metrics.rows,
    insertedPlayers: metrics.insertedPlayers,
    annualBytes,
    yearsTo500MB: LIMIT_BYTES / annualBytes,
    roundTrip: isDeepStrictEqual(
      metrics.actual,
      users.flatMap((user) => user.entries),
    ),
    parents: metrics.parents,
    idsValid:
      metrics.idsValid ?? users.every((user) => user.id.length === 36 && user.playerUuid.length === 36),
    payloadAtOmitted: metrics.payloadAtOmitted ?? true,
  }
}

export function measureStorage(options = {}) {
  const dataset = buildDataset(options)
  const { users, config } = dataset
  return {
    config,
    originalEntries: users.reduce((sum, user) => sum + user.entries.length, 0),
    modes: [
      mode('バイナリ・まとめて', measuredRows(users, config), users, config),
      mode('バイナリ・1件ずつ', measuredRows(users, config, { single: true }), users, config),
      mode('文字列IDとJSON・1件ずつ', legacyRows(users), users, config),
      mode('JSON・まとめて', measuredRows(users, config, { json: true }), users, config),
    ],
  }
}

function megabytes(bytes) {
  return `${(bytes / 1_000_000).toFixed(2)}MB`
}

export function formatReport(report) {
  const { config, originalEntries, modes } = report
  const lines = [
    `保存サイズの比較　${config.players}人 × ${config.days}日、1人1日${config.answersPerDay}問 + ${config.gamesPerDay}試合、全${originalEntries}件`,
    '方式 | 実測 | 1年換算 | 500MBまで',
  ]
  for (const item of modes) {
    lines.push(
      `${item.name} | ${megabytes(item.bytes)} (${item.rows}行) | ${megabytes(item.annualBytes)} | ${item.yearsTo500MB.toFixed(2)}年`,
    )
  }
  lines.push(
    modes.every((item) => item.roundTrip) ? '全件の復元を確認しました。' : '復元結果に不一致があります。',
  )
  return lines.join('\n')
}

if (import.meta.main) {
  const [players = `${DEFAULTS.players}`, days = `${DEFAULTS.days}`] = process.argv.slice(2)
  const report = measureStorage({ players: Number(players), days: Number(days) })
  console.log(formatReport(report))
  if (!report.modes.every((mode) => mode.roundTrip)) process.exitCode = 1
}
