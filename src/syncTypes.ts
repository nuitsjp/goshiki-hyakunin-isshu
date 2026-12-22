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

export function hex(data: Uint8Array) {
  return Array.from(data, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function bytes(hex: string) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    throw new RangeError('成績データを読み取れません。')
  }
  const data = new Uint8Array(hex.length / 2)
  for (let i = 0; i < data.length; i++) data[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return data
}
