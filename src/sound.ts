import { voiceUrl, type Voice } from './voices'

export class Reader {
  private context = new AudioContext({ sampleRate: 24000 })
  private volume = this.context.createGain()
  private controller = new AbortController()
  private buffer!: AudioBuffer
  private next?: { id: number; audio: Promise<AudioBuffer> }
  private current?: AudioBufferSourceNode
  private start = 0

  constructor(
    private readonly voice: Voice,
    first?: number,
  ) {
    this.volume.connect(this.context.destination)
    if (first) this.prefetch(first)
  }

  private prefetch(id: number) {
    this.next = { id, audio: this.decode(id) }
    // 次の歌を使うときに同じPromiseを待ってエラーを通知する。
    this.next.audio.catch(() => {})
  }

  private async decode(id: number) {
    const url = voiceUrl(this.voice, id)
    const response = await fetch(url, { signal: this.controller.signal })
    if (!response.ok) throw new Error(url)
    const data = await response.arrayBuffer()
    this.controller.signal.throwIfAborted()
    return this.context.decodeAudioData(data)
  }

  async load(id: number, next?: number) {
    const current = this.next?.id === id ? this.next.audio : this.decode(id)
    this.next = undefined
    this.buffer = await current
    this.controller.signal.throwIfAborted()
    if (next) this.prefetch(next)
  }

  get elapsed() {
    return (this.context.currentTime - this.start) * 1000
  }

  stop() {
    this.current?.stop()
    this.current = undefined
  }

  play(offset = 0) {
    this.stop()
    const source = this.context.createBufferSource()
    source.buffer = this.buffer
    source.connect(this.volume)
    this.current = source
    const now = this.context.currentTime
    this.start = now - offset / 1000
    source.start(now, offset / 1000)
  }

  cue(type: 'fault' | 'player' | 'cpu') {
    const tone = this.context.createOscillator()
    const fade = this.context.createGain()
    const now = this.context.currentTime
    tone.frequency.value = { fault: 170, player: 880, cpu: 440 }[type]
    tone.type = type === 'fault' ? 'triangle' : 'sine'
    fade.gain.value = 0.16
    fade.gain.exponentialRampToValueAtTime(0.001, now + 0.24)
    tone.connect(fade)
    fade.connect(this.volume)
    tone.start()
    tone.stop(now + 0.25)
  }

  mute(muted: boolean) {
    this.volume.gain.value = muted ? 0 : 1
  }

  pause() {
    return this.context.suspend()
  }
  resume() {
    return this.context.resume()
  }
  close() {
    this.controller.abort()
    return this.context.close()
  }
}
