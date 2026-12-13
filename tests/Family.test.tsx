import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Family } from '../src/Family'
import type { FamilyAction, FamilyProps } from '../src/familyTypes'

afterEach(cleanup)

const player = (id: number, name: string, avatar = 0) => ({ id, name, avatar })

function setup(overrides: Partial<FamilyProps> = {}) {
  const act = vi.fn<(action: FamilyAction) => Promise<void>>().mockResolvedValue(undefined)
  const close = vi.fn()
  const props: FamilyProps = {
    voice: 'fola',
    changeVoice: vi.fn(),
    user: null,
    status: 'ready',
    guest: { games: 0, answers: 0 },
    close,
    act,
    ...overrides,
  }
  render(<Family {...props} />)
  return { act, close }
}

describe('Family', () => {
  it('未ログインではログイン案内、ゲスト利用、プライバシーリンクを表示する', async () => {
    const { act, close } = setup({ guest: { games: 2, answers: 7 } })

    expect(screen.getByRole('heading', { name: 'おうちの設定' })).toBeTruthy()
    expect(screen.getByText(/Googleアカウントでログイン/)).toBeTruthy()
    expect(screen.getByText(/ゲストの記録.*2試合・7問/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'プライバシーについて' }).getAttribute('href')).toBe(
      '/about.html',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Googleでログイン' }))
    await waitFor(() => expect(act).toHaveBeenCalledWith({ type: 'login' }))
    expect(close).toHaveBeenCalledOnce()

    cleanup()
    const guest = setup()
    fireEvent.click(screen.getByRole('button', { name: 'このままゲストで遊ぶ' }))
    await waitFor(() => expect(guest.act).toHaveBeenCalledWith({ type: 'guest' }))
  })

  it('プロフィールを選択・追加でき、名前をトリムして1〜12文字に制限する', async () => {
    const { act } = setup({
      user: { id: 'parent-1', players: [player(1, 'あお', 0), player(2, 'あか', 1)] },
      active: player(1, 'あお', 0),
    })

    expect(screen.getByRole('heading', { name: 'だれが遊ぶ？' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /あお/ }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /あか/ }))
    await waitFor(() => expect(act).toHaveBeenCalledWith({ type: 'select', id: 2 }))

    const name = screen.getByRole('textbox', { name: 'プロフィール名' })
    fireEvent.change(name, { target: { value: '  みどり  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'プロフィールを作る' }))
    await waitFor(() => expect(act).toHaveBeenCalledWith({ type: 'add', name: 'みどり', avatar: 0 }))

    fireEvent.change(name, { target: { value: '                ' } })
    fireEvent.click(screen.getByRole('button', { name: 'プロフィールを作る' }))
    expect(screen.getByRole('alert').textContent).toContain('1〜12文字')
    fireEvent.change(name, { target: { value: 'あいうえおかきくけこさしす' } })
    fireEvent.click(screen.getByRole('button', { name: 'プロフィールを作る' }))
    expect(screen.getByRole('alert').textContent).toContain('12文字以内')
  })

  it('プロフィールがないときは選択案内を省き、作成欄だけを開いておく', () => {
    setup({ user: { id: 'parent-1', players: [] } })

    expect(screen.queryByRole('heading', { name: 'だれが遊ぶ？' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'プロフィールを作る' })).toBeTruthy()
    expect(screen.getByText('プロフィールを追加').closest('details')?.open).toBe(true)
    const cat = screen.getByRole('button', { name: 'ねこ' })
    expect(cat.textContent).toBe('🐱')
    fireEvent.click(cat)
    expect(cat.getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('プロフィールがあるときは作成欄を折りたたみ、プロフィール名を別々に判別できる', () => {
    const longName = 'まっちゃいろふくちゃん'
    setup({
      user: { id: 'parent-1', players: [player(1, longName), player(2, 'あお')] },
      active: player(2, 'あお'),
    })

    expect(screen.getByRole('heading', { name: 'だれが遊ぶ？' })).toBeTruthy()
    expect(screen.getByRole('button', { name: longName })).toBeTruthy()
    expect(screen.getByText('プロフィールを追加').closest('details')?.open).toBe(false)
  })

  it('ゲスト記録は移行先を確認してから選択中のプロフィールへ取り込む', async () => {
    const { act } = setup({
      user: { id: 'parent-1', players: [player(1, 'あお')] },
      active: player(1, 'あお'),
      guest: { games: 3, answers: 11 },
    })

    expect(screen.getByText(/この端末に3試合・11問の記録/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'あおへ取り込む' }))
    expect(screen.getByRole('heading', { name: '取り込みの確認' })).toBeTruthy()
    expect(screen.getByText(/あおに保存した分だけ/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '取り込む' }))
    await waitFor(() => expect(act).toHaveBeenCalledWith({ type: 'import', id: 1 }))
  })

  it('移行確認を取り消せる', () => {
    setup({
      user: { id: 'parent-1', players: [player(1, 'あお')] },
      active: player(1, 'あお'),
      guest: { games: 1, answers: 2 },
    })

    fireEvent.click(screen.getByRole('button', { name: 'あおへ取り込む' }))
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }))
    expect(screen.queryByRole('heading', { name: '取り込みの確認' })).toBeNull()
  })

  it('同期中またはオフラインでは削除・ログアウトを許可せず、再試行を表示する', () => {
    setup({
      user: { id: 'parent-1', players: [player(1, 'あお')] },
      active: player(1, 'あお'),
      status: 'offline',
    })

    expect(screen.getByText('同期できません')).toBeTruthy()
    expect(screen.getByRole('button', { name: '再試行' })).toBeTruthy()
    expect((screen.getByRole('button', { name: 'ログアウト' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'アカウントを削除' }) as HTMLButtonElement).disabled).toBe(
      true,
    )
    expect((screen.getByRole('button', { name: 'プロフィールを削除' }) as HTMLButtonElement).disabled).toBe(
      true,
    )
  })

  it('再試行とログアウトを実行できる', async () => {
    const offline = setup({
      user: { id: 'parent-1', players: [player(1, 'あお')] },
      active: player(1, 'あお'),
      status: 'offline',
    })
    fireEvent.click(screen.getByRole('button', { name: '再試行' }))
    await waitFor(() => expect(offline.act).toHaveBeenCalledWith({ type: 'refresh' }))

    cleanup()
    const ready = setup({
      user: { id: 'parent-1', players: [player(1, 'あお')] },
      active: player(1, 'あお'),
    })
    fireEvent.click(screen.getByRole('button', { name: 'ログアウト' }))
    await waitFor(() => expect(ready.act).toHaveBeenCalledWith({ type: 'signout' }))
  })

  it('削除は対象と影響を示し、確認語を入力するまで実行しない', async () => {
    const { act, close } = setup({
      user: { id: 'parent-1', players: [player(1, 'あお')] },
      active: player(1, 'あお'),
    })

    const manage = screen.getByText('保護者の管理')
    expect(manage.closest('details')?.open).toBe(false)
    fireEvent.click(manage)
    fireEvent.click(screen.getByRole('button', { name: 'プロフィールを削除' }))
    expect(screen.getByRole('heading', { name: 'プロフィールを削除しますか？' })).toBeTruthy()
    expect(screen.getByText(/あおのプロフィールと記録/)).toBeTruthy()
    expect(screen.getByText(/「削除」と入力/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'アカウントを削除' })).toBeNull()
    const confirm = screen.getByRole('textbox', { name: '確認入力' })
    fireEvent.click(screen.getByRole('button', { name: '削除を実行' }))
    expect(act).not.toHaveBeenCalled()
    fireEvent.change(confirm, { target: { value: '削除' } })
    fireEvent.click(screen.getByRole('button', { name: '削除を実行' }))
    await waitFor(() => expect(act).toHaveBeenCalledWith({ type: 'delete', id: 1 }))
    expect(close).toHaveBeenCalledOnce()
  })

  it('アカウント削除は専用の確認語を要求する', async () => {
    const { act } = setup({
      user: { id: 'parent-1', players: [player(1, 'あお')] },
      active: player(1, 'あお'),
    })

    fireEvent.click(screen.getByText('保護者の管理'))
    fireEvent.click(screen.getByRole('button', { name: 'アカウントを削除' }))
    expect(screen.getByRole('heading', { name: 'アカウントを削除しますか？' })).toBeTruthy()
    expect(screen.getByText(/Googleアカウントは削除されません/)).toBeTruthy()
    const confirm = screen.getByRole('textbox', { name: '確認入力' })
    fireEvent.click(screen.getByRole('button', { name: '削除を実行' }))
    expect(screen.getByRole('alert').textContent).toContain('アカウントを削除')
    fireEvent.change(confirm, { target: { value: 'アカウントを削除' } })
    fireEvent.click(screen.getByRole('button', { name: '削除を実行' }))
    await waitFor(() => expect(act).toHaveBeenCalledWith({ type: 'deleteAccount' }))
  })

  it('同期中の表示と6プロフィール上限を示す', () => {
    const players = Array.from({ length: 6 }, (_, index) => player(index + 1, `子${index + 1}`, index))
    setup({ user: { id: 'parent-1', players }, active: players[0], status: 'pending' })

    expect(screen.getByText('同期中…')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'プロフィールを作る' }) as HTMLButtonElement).disabled).toBe(
      true,
    )
    expect(screen.getByText('プロフィールは6人まで作れます。')).toBeTruthy()
  })

  it('親から返った日本語の失敗理由を表示し、閉じない', async () => {
    const act = vi
      .fn<(action: FamilyAction) => Promise<void>>()
      .mockRejectedValue(new Error('通信に失敗しました'))
    const close = vi.fn()
    setup({ act, close })

    fireEvent.click(screen.getByRole('button', { name: 'Googleでログイン' }))
    expect((await screen.findByRole('alert')).textContent).toContain('通信に失敗しました')
    expect(close).not.toHaveBeenCalled()
  })

  it('Error以外の失敗にも一般的なエラーを表示する', async () => {
    const act = vi.fn<(action: FamilyAction) => Promise<void>>().mockRejectedValue('unknown')
    setup({ act })

    fireEvent.click(screen.getByRole('button', { name: 'Googleでログイン' }))
    expect((await screen.findByRole('alert')).textContent).toContain('処理に失敗しました')
  })
})
