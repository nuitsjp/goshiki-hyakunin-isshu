export const voices = {
  fola: 'Fola（やさしく）',
  kira: 'Kira（はっきり）',
  ludo: 'Ludo（低く穏やかに）',
  nanami: 'Nanami（なめらかに）',
}

export type Voice = keyof typeof voices
export const voiceKey = 'karuta-voice'
export function storedVoice(): Voice {
  try {
    const key = localStorage.getItem(voiceKey)
    if (key && Object.hasOwn(voices, key)) return key as Voice
  } catch {
    // ブラウザーが保存を禁止している場合も初期設定で開始できる。
  }
  return 'fola'
}

export function voiceUrl(voice: Voice, id: number) {
  return `/voice/${voice}/${String(id).padStart(3, '0')}.mp3`
}
