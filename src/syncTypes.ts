import type { Color } from './game'
import type { Entry } from './records'

export type Block = { key: string; entries: Entry[] }
export type Setting = { color: Color; level: number | null; at: number }
export const uploadLimit = 16
type PackedBlock = { key: string; data: string }
export type SyncRequest = { after: number; blocks?: PackedBlock[]; levels?: Setting[] }
export type SyncReply = {
  blocks: (PackedBlock & { seq: number })[]
  levels: Setting[]
  more: boolean
}

const pairs = Array.from({ length: 256 }, (_, byte) => byte.toString(16).padStart(2, '0'))
const digits = new Uint8Array(128)
for (let i = 0; i < 16; i++) {
  const digit = i.toString(16)
  digits[digit.charCodeAt(0)] = i
  digits[digit.toUpperCase().charCodeAt(0)] = i
}

export function hex(data: Uint8Array) {
  let result = ''
  for (const byte of data) result += pairs[byte]
  return result
}

export function bytes(hex: string) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    throw new RangeError('成績データを読み取れません。')
  }
  const data = new Uint8Array(hex.length / 2)
  for (let i = 0; i < data.length; i++)
    data[i] = (digits[hex.charCodeAt(i * 2)] << 4) | digits[hex.charCodeAt(i * 2 + 1)]
  return data
}
