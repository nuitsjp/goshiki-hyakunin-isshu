import { afterEach, expect, it, vi } from 'vitest'
import { Reader } from '../src/sound'

function create(voice: 'fola' | 'nanami' = 'fola', first?: number) {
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
  vi.stubGlobal('AudioContext', vi.fn(fakeAudioContext))
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(new ArrayBuffer(2))),
  )
  return { player: new Reader(voice, first), audio, source, tone, gain }
}
afterEach(() => vi.unstubAllGlobals())

it('途中から音声を再生したときにも歌の先頭からの時間を返す', async () => {
  const { player, audio, source } = create()
  await player.load(1)
  player.play(750)
  expect(source.start).toHaveBeenCalledWith(4, 0.75)
  audio.currentTime += 1
  expect(player.elapsed).toBe(1750)
})

it('必要な札だけを取得し、再生位置と字幕の時計を同じにする', async () => {
  const { player, audio, source, tone, gain } = create()
  expect(AudioContext).toHaveBeenCalledWith({ sampleRate: 24000 })
  await player.load(1, 100)
  expect(fetch).toHaveBeenCalledWith(
    '/voice/fola/001.mp3',
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  )
  expect(fetch).toHaveBeenCalledWith('/voice/fola/100.mp3', expect.anything())
  player.mute(true)
  expect(gain.gain.value).toBe(0)
  player.mute(false)
  expect(gain.gain.value).toBe(1)
  player.play()
  audio.currentTime += 1
  expect(player.elapsed).toBe(1000)
  await player.load(100)
  expect(audio.decodeAudioData).toHaveBeenCalledTimes(2)
  expect(fetch).toHaveBeenCalledTimes(2)
  player.play()
  expect(source.stop).toHaveBeenCalledTimes(1)
  expect(player.elapsed).toBe(0)
  player.pause()
  expect(audio.suspend).toHaveBeenCalled()
  player.resume()
  expect(audio.resume).toHaveBeenCalledTimes(1)
  player.cue('player')
  expect(tone.frequency.value).toBeGreaterThan(500)
  player.cue('cpu')
  player.cue('fault')
  expect(tone.frequency.value).toBeLessThan(300)
  player.stop()
  expect(source.stop).toHaveBeenCalledTimes(2)
  const signal = vi.mocked(fetch).mock.calls[0][1]?.signal
  player.close()
  expect(signal?.aborted).toBe(true)
  expect(audio.close).toHaveBeenCalled()
})

it('先読みの失敗はその歌を使うときに伝える', async () => {
  const { player } = create()
  vi.mocked(fetch)
    .mockResolvedValueOnce(new Response(new ArrayBuffer(2)))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
  await player.load(2, 3)
  await expect(player.load(3, 4)).rejects.toThrow('003.mp3')
  expect(fetch).toHaveBeenCalledTimes(2)
  await player.load(3, 4)
  expect(vi.mocked(fetch).mock.calls.map(([path]) => path)).toEqual([
    '/voice/fola/002.mp3',
    '/voice/fola/003.mp3',
    '/voice/fola/003.mp3',
    '/voice/fola/004.mp3',
  ])
})

it('終了したときは遅れて受け取った音声をデコードしない', async () => {
  const { player, audio } = create()
  const loading = player.load(1, 2)
  player.close()
  await expect(loading).rejects.toMatchObject({ name: 'AbortError' })
  expect(audio.decodeAudioData).not.toHaveBeenCalled()
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('音声が取得できないときは読み込みを中止する', async () => {
  const { player } = create()
  vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }))
  await expect(player.load(67)).rejects.toThrow('067.mp3')
})

it('設定した読み手で本札と次札の両方を読み込む', async () => {
  const { player } = create('nanami')
  await player.load(3, 8)
  expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
    '/voice/nanami/003.mp3',
    '/voice/nanami/008.mp3',
  ])
})

it('配札前に最初の1首だけ取得し、配札後の読み込みと共有する', async () => {
  const { player, audio } = create('nanami', 3)
  expect(fetch).toHaveBeenCalledExactlyOnceWith('/voice/nanami/003.mp3', expect.anything())
  await player.load(3, 8)
  await player.load(8)
  expect(audio.decodeAudioData).toHaveBeenCalledTimes(2)
  expect(fetch).toHaveBeenCalledTimes(2)
})
