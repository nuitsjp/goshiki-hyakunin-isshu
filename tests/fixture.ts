import { vi } from 'vitest'
import type { Poem } from '../src/game'
import type { Reader } from '../src/sound'

export const poems: Poem[] = Array.from('あいうえおかきくけこさしすせそたちつてと', (key, i) => ({
  id: i + 1,
  key,
  upper: `${key}のうた`,
  lower: `${key}のふだ`,
  color: '青',
  timing: { ends: [200, 400, 600, 800], lower: 3500, duration: 7000 },
}))

export function mockReader() {
  return {
    elapsed: 0,
    stop: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    cue: vi.fn(),
    mute: vi.fn(),
    close: vi.fn(),
    load: vi.fn(async () => {}),
  } satisfies Pick<Reader, keyof Reader>
}
