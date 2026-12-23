import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Ranking, saveTime } from '../src/Ranking'

const course = { color: '青', reverse: false, rankingId: 'guest' } as const

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
})

it('色・方向・プロフィール別に速い順で5件だけ残す', () => {
  let now = Date.now()
  vi.spyOn(Date, 'now').mockImplementation(() => now++)
  for (const ms of [63000, 61000, 65000, 67000, 62000, 64000]) saveTime(course, ms)
  saveTime({ ...course, color: '緑' }, 1)
  saveTime({ ...course, reverse: true }, 2)
  saveTime({ ...course, rankingId: 'family:1' }, 3)
  render(<Ranking {...course} />)
  expect(screen.getAllByText(/^\d+:\d\d\.\d\d$/).map((el) => el.textContent)).toEqual([
    '1:01.00',
    '1:02.00',
    '1:03.00',
    '1:04.00',
    '1:05.00',
  ])
})

it('保存先を開けないとき、ランキングを読み込めないことを伝える', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw Error()
  })
  render(<Ranking {...course} />)
  expect(screen.getByRole('alert').textContent).toContain('ランキングを読み込めません')
})
