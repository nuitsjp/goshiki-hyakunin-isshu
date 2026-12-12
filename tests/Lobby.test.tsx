import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import { Lobby } from '../src/Lobby'

afterEach(cleanup)
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const setup = () => {
  const start = vi.fn()
  const toggle = vi.fn()
  render(
    <Lobby
      initial={{ color: '青', level: 3, mode: 'battle' }}
      results={[
        {
          color: '青',
          level: 3,
          won: true,
          player: 9,
          cpu: 8,
          rounds: [{ id: 1, taken: false, fault: true, ms: null }],
        },
      ]}
      muted={false}
      toggle={toggle}
      start={start}
    />,
  )
  return { start, toggle }
}
it('五色と5段階から選んだ条件で対戦する', () => {
  const { start, toggle } = setup()
  click('音を消す')
  expect(toggle).toHaveBeenCalledOnce()
  click('オレンジ')
  click('名人')
  click('対戦をはじめる')
  expect(start).toHaveBeenCalledWith({ color: 'オレンジ', level: 5, mode: 'battle' })
})
it('遊び方の開閉と練習の切り替え', () => {
  const { start } = setup()
  click('遊び方')
  expect(screen.getByRole('dialog').textContent).toContain('17首')
  click('閉じる')
  expect(screen.queryByRole('dialog')).toBeNull()
  click('練習')
  click('練習をはじめる')
  expect(start).toHaveBeenCalledWith({ color: '青', level: 3, mode: 'practice' })
  click('対戦')
  click('対戦をはじめる')
  expect(start).toHaveBeenLastCalledWith({ color: '青', level: 3, mode: 'battle' })
})
it('色ごとの成績から苦手札を指定できる', () => {
  const { start } = setup()
  click('成績')
  expect(screen.getByText('100%')).toBeTruthy()
  click('青の苦手な札を練習')
  expect(start).toHaveBeenCalledWith({ color: '青', level: 3, mode: 'practice', ids: [1] })
  click('練習')
  click('苦手な札')
  click('練習をはじめる')
  expect(start).toHaveBeenLastCalledWith({ color: '青', level: 3, mode: 'practice', ids: [1] })
  click('緑')
  click('練習をはじめる')
  expect(start).toHaveBeenLastCalledWith({ color: '緑', level: 3, mode: 'practice' })
})
