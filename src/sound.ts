export class Reader {
  private context = new AudioContext()
  private volume = this.context.createGain()
  private buffers = new Map<number, AudioBuffer>()
  private current?: AudioBufferSourceNode
  private start = 0

  constructor() {
    this.volume.connect(this.context.destination)
  }

  async load(ids: number[]) {
    const ready = this.resume()
    const tracks = ids.map(async (id) => {
      const url = `/voice/${String(id).padStart(3, '0')}.mp3`
      const response = await fetch(url)
      if (!response.ok) throw new Error(url)
      this.buffers.set(id, await this.context.decodeAudioData(await response.arrayBuffer()))
    })
    await Promise.all([ready, ...tracks])
  }

  get elapsed() {
    return (this.context.currentTime - this.start) * 1000
  }

  stop() {
    this.current?.stop()
    this.current = undefined
  }

  play(id: number) {
    this.stop()
    const source = this.context.createBufferSource()
    source.buffer = this.buffers.get(id) as AudioBuffer
    source.connect(this.volume)
    this.current = source
    this.start = this.context.currentTime
    source.start(this.start)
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
    return this.context.close()
  }
}
