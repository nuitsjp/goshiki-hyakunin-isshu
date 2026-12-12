import type { Color } from './game'
import type { Entry } from './records'

export type Block = { key: string; entries: Entry[] }
export type Setting = { color: Color; level: number | null; at: number }
export type SyncRequest = { after: number; block?: Block; levels?: Setting[] }
export type SyncReply = {
  blocks: { key: string; seq: number; data: string }[]
  levels: Setting[]
  more: boolean
}

export function bytes(hex: string) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    throw new RangeError('成績データを読み取れません。')
  }
  return Uint8Array.from({ length: hex.length / 2 }, (_, i) =>
    Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16),
  )
}
