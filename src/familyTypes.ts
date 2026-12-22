import type { Voice } from './voices'

// 絵文字は端末の書体を使う。日本語のWebフォントに含めない。
export const avatars = [
  { name: 'うさぎ', icon: '\u{1F430}' },
  { name: 'ねこ', icon: '\u{1F431}' },
  { name: 'くま', icon: '\u{1F43B}' },
  { name: 'パンダ', icon: '\u{1F43C}' },
  { name: 'きつね', icon: '\u{1F98A}' },
  { name: 'ペンギン', icon: '\u{1F427}' },
] as const
export type Player = { id: number; name: string; avatar: number }
export type FamilyUser = { id: string; players: Player[] }
export type SyncStatus = 'ready' | 'pending' | 'offline'
export type FamilyAction =
  | { type: 'login' }
  | { type: 'signout' }
  | { type: 'deleteAccount' }
  | { type: 'guest' }
  | { type: 'refresh' }
  | { type: 'add'; name: string; avatar: number }
  | { type: 'select' | 'delete' | 'import'; id: number }

export type FamilyProps = {
  voice: Voice
  changeVoice: (voice: Voice) => void
  user: FamilyUser | null
  active?: Player
  status: SyncStatus
  guest: { games: number; answers: number }
  close: () => void
  act: (action: FamilyAction) => Promise<void>
}
