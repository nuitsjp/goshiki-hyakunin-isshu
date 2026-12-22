import { colors, regulation, type Color, type Round } from './game.ts'
import type { Entry, Result } from './records.ts'

const modes = [undefined, 'teach', 'listen', 'flick', 'trip'] as const
const magic = 0x4b
const version = 1
export const blockSize = 50

function check(condition: unknown): asserts condition {
  if (!condition) throw new RangeError('成績データが不正です。')
}

function integer(value: number, min = 0, max = Number.MAX_SAFE_INTEGER) {
  check(Number.isSafeInteger(value) && value >= min && value <= max)
  return value
}

function flag(value: boolean, mask: number) {
  check(typeof value === 'boolean')
  return value ? mask : 0
}

// 同じ色の20枚を0〜19で表す。取り札を重複して記録しない。
function card(id: number, color: number, used?: Set<number>) {
  const index = integer(integer(id, 1, 100) - color * 20 - 1, 0, 19)
  check(!used?.has(id))
  used?.add(id)
  return index
}

export function pack(entries: unknown) {
  check(Array.isArray(entries))
  const out = [magic, version, integer(entries.length, 1, blockSize)]
  // 7ビットずつ格納し、最上位ビットで続きの有無を示す。日時は32ビットに収まらない。
  function write(value: number) {
    integer(value)
    while (value >= 128) {
      out.push(128 + (value % 128))
      value = Math.floor(value / 128)
    }
    out.push(value)
  }

  let previous = 0
  for (const entry of entries as Entry[]) {
    check(entry && typeof entry === 'object')
    const color = colors.indexOf(entry.color as Color)
    check(color >= 0)
    if (!('rounds' in entry)) {
      card(entry.id, color)
      const at = integer(entry.at)
      // 練習中の短い間隔を差分にする。時計が戻ったときは絶対時刻で保存する。
      const flags = flag(entry.correct, 1) | flag(entry.hint, 2) | (at < previous ? 4 : 0)
      out.push(0, entry.id, flags | (integer(modes.indexOf(entry.play)) << 3))
      write(entry.ms)
      write(at < previous ? at : at - previous)
      previous = at
      continue
    }

    const { rounds, decider, automatic, at } = entry
    check(Array.isArray(rounds) && rounds.length === regulation)
    const flags =
      flag(entry.won, 1) |
      (at === undefined ? 0 : 2) |
      (automatic === undefined ? 0 : 4 | flag(automatic, 8)) |
      (decider === undefined ? 0 : 16)
    out.push(
      entry.special === 'pair' ? 10 : entry.special === 'echo' ? 11 : 1,
      color * 32 + flags,
      integer(entry.level, 1, 100),
      integer(entry.player, 0, regulation),
      integer(entry.cpu, 0, regulation),
    )
    if (at !== undefined) write(at)
    const used = new Set<number>()
    for (const round of decider === undefined ? rounds : [...rounds, decider]) {
      check(round)
      const { id, taken, fault, skipped, ms } = round
      check(taken === (ms !== null))
      // 通常の札は番号5ビットと取得・お手つきの2ビットで1バイトに収まる。
      write(
        card(id, color, used) |
          flag(taken, 32) |
          flag(fault, 64) |
          (skipped === undefined ? 0 : 128 | flag(skipped, 256)),
      )
      if (ms !== null) write(ms)
    }
  }
  return new Uint8Array(out)
}

export function unpack(data: Uint8Array): Entry[] {
  let offset = 0
  function byte() {
    check(offset < data.length)
    return data[offset++]
  }
  function read() {
    let value = 0
    for (let factor = 1; factor <= Number.MAX_SAFE_INTEGER; factor *= 128) {
      const digit = byte()
      value += (digit & 127) * factor
      if (digit < 128) return integer(value)
    }
    throw new RangeError('成績データの整数が大きすぎます。')
  }

  check(byte() === magic && byte() === version)
  const count = integer(byte(), 1, blockSize)
  const entries: Entry[] = []
  let previous = 0
  while (entries.length < count) {
    const type = byte()
    if (type === 0) {
      const id = integer(byte(), 1, 100)
      const color = colors[Math.floor((id - 1) / 20)]
      const flags = integer(byte(), 0, modes.length * 8 - 1)
      const play = modes[flags >> 3]
      const ms = read()
      const at = integer(read() + (flags & 4 ? 0 : previous))
      entries.push({ ...(play && { play }), id, color, correct: !!(flags & 1), hint: !!(flags & 2), ms, at })
      previous = at
      continue
    }

    check(type === 1 || type === 10 || type === 11)
    const flags = byte()
    const color = flags >> 5
    check(colors[color] && (!(flags & 8) || flags & 4))
    const game: Result = {
      color: colors[color],
      won: !!(flags & 1),
      level: integer(byte(), 1, 100),
      player: integer(byte(), 0, regulation),
      cpu: integer(byte(), 0, regulation),
      rounds: [],
    }
    if (type === 10) game.special = 'pair'
    if (type === 11) game.special = 'echo'
    if (flags & 2) game.at = read()
    if (flags & 4) game.automatic = !!(flags & 8)
    const used = new Set<number>()
    function readRound(): Round {
      const bits = integer(read(), 0, 511)
      const id = color * 20 + (bits & 31) + 1
      card(id, color, used)
      const taken = !!(bits & 32)
      const round: Round = { id, taken, fault: !!(bits & 64), ms: taken ? read() : null }
      if (bits & 128) round.skipped = !!(bits & 256)
      return round
    }
    game.rounds = Array.from({ length: regulation }, readRound)
    if (flags & 16) game.decider = readRound()
    entries.push(game)
  }
  check(offset === data.length)
  return entries
}
