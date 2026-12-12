import { afterEach, expect, it, vi } from 'vitest'
import { Reader } from '../src/sound'

function create() {
  const source = { connect: vi.fn(), start: vi.fn(), stop: vi.fn() }
  const tone = { ...source, stop: vi.fn(), frequency: { value: 0 }, type: '' }
  const gain = { connect: vi.fn(), gain: { value: 1, exponentialRampToValueAtTime: vi.fn() } }
  const audio = {
    currentTime: 4,
    createGain: () => gain,
    createBufferSource: () => source,
    createOscillator: () => tone,
    decodeAudioData: vi.fn(),
    resume: vi.fn(),
    suspend: vi.fn(),
    close: vi.fn(),
  }
  function fakeAudioContext() {
    return audio
  }
  vi.stubGlobal('AudioContext', fakeAudioContext)
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(new ArrayBuffer(2))),
  )
  return { player: new Reader(), audio, source, tone, gain }
}
afterEach(() => vi.unstubAllGlobals())

it('必要な札だけを取得し、再生位置と字幕の時計を同じにする', async () => {
  const { player, audio, source, tone, gain } = create()
  await player.load([1, 100])
  expect(fetch).toHaveBeenCalledWith('/voice/001.mp3')
  expect(fetch).toHaveBeenCalledWith('/voice/100.mp3')
  expect(audio.decodeAudioData).toHaveBeenCalledTimes(2)
  player.mute(true)
  expect(gain.gain.value).toBe(0)
  player.mute(false)
  expect(gain.gain.value).toBe(1)
  player.play(1)
  audio.currentTime += 1
  expect(player.elapsed).toBe(1000)
  player.play(100)
  expect(source.stop).toHaveBeenCalledTimes(1)
  expect(player.elapsed).toBe(0)
  player.pause()
  expect(audio.suspend).toHaveBeenCalled()
  player.resume()
  expect(audio.resume).toHaveBeenCalledTimes(2)
  player.cue('player')
  expect(tone.frequency.value).toBeGreaterThan(500)
  player.cue('cpu')
  player.cue('fault')
  expect(tone.frequency.value).toBeLessThan(300)
  player.stop()
  expect(source.stop).toHaveBeenCalledTimes(2)
  player.close()
  expect(audio.close).toHaveBeenCalled()
})

it('音声が取得できないときは読み込みを中止する', async () => {
  const { player } = create()
  vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }))
  await expect(player.load([67])).rejects.toThrow('067.mp3')
})
