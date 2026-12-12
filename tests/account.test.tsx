import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/App'
import { mockReader, poems } from './fixture'
import { loadResults, saveResult } from '../src/records'
import { unpack } from '../src/packed'
import * as cloud from '../src/cloud'
import * as remote from '../src/remote'
import type { Player } from '../src/familyTypes'
import type { SyncRequest, SyncReply } from '../src/syncTypes'

const reader = mockReader()
vi.mock('../src/sound', () => {
  function FakeReader() {
    return reader
  }
  return { Reader: FakeReader }
})
const hana = { id: 1, avatar: 0, name: 'はな' }
const sora = { id: 2, avatar: 1, name: 'そら' }
const answer = { color: '青', id: 4, correct: false, hint: true, ms: 1400, at: 1500 }
let players: Player[]
let rows: Map<string, SyncReply>
let offline: boolean
const requests = vi.fn(async (url: string, init: RequestInit) => {
  if (offline) throw new TypeError('network')
  const path = url.replace('/api/', '')
  if (path === 'auth/sign-in/social') return Response.json({ url: '#google' })
  if (path === 'family') return Response.json({ id: 'user', players })
  if (path === 'players') {
    const { name, avatar } = JSON.parse(String(init.body))
    const profile = { name, avatar, id: 3 }
    players.push(profile)
    return Response.json(profile)
  }
  if (path.endsWith('/sync')) {
    if (!players.some((player) => path === `players/${player.id}/sync`))
      return new Response(null, { status: 404 })
    const state: SyncReply = rows.get(path) ?? { levels: [], blocks: [], more: false }
    const { after, blocks, levels } = JSON.parse(String(init.body)) as SyncRequest
    for (const block of blocks ?? []) {
      if (!state.blocks.some((b) => b.key === block.key))
        state.blocks.push({ seq: state.blocks.length + 1, ...block })
    }
    if (levels?.length) state.levels = levels
    rows.set(path, state)
    return Response.json({ ...state, blocks: state.blocks.filter((b) => b.seq > after) })
  }
  if (path.startsWith('players/') && init.method === 'DELETE') {
    players = players.filter((p) => path !== `players/${p.id}`)
    return new Response(null, { status: 204 })
  }
  if (path === 'auth/delete-user' || path === 'auth/sign-out') return Response.json({ success: true })
  throw Error(path)
})
beforeEach(() => {
  players = [hana, sora]
  offline = false
  rows = new Map()
  requests.mockClear()
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('fetch', requests)
  vi.spyOn(Math, 'random').mockReturnValue(0.999)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
})
function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}
async function dialog() {
  return within(await screen.findByRole('dialog'))
}
async function open() {
  click('おうちの設定')
  return dialog()
}
async function signedIn() {
  window.history.replaceState(null, '', '/?family')
  render(<App poems={poems} />)
  return dialog()
}
async function choose(name: string) {
  fireEvent.click((await dialog()).getByRole('button', { name }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await screen.findByText(name)
}
async function confirm(value: string) {
  fireEvent.change(screen.getByRole('textbox', { name: '確認入力' }), { target: { value } })
  click('削除を実行')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
}

it('ゲストでは起動時の通信が不要で、設定からだけGoogleログインを開始する', async () => {
  render(<App poems={poems} />)
  expect(screen.getByRole('button', { name: 'おうちの設定', description: /保護者のログイン/ })).toBeTruthy()
  await open()
  expect(requests).not.toHaveBeenCalled()
  click('Googleでログイン')
  await waitFor(() => expect(window.location.hash).toBe('#google'))
})

it('端末の成績を読み込み中に対戦を始めても手動レベルを使う', async () => {
  window.localStorage.setItem('karuta-player', '1')
  let resume!: () => void
  const pause = new Promise<void>((resolve) => {
    resume = resolve
  })
  vi.spyOn(cloud, 'readPlayer').mockImplementation(async () => {
    await pause
    return { manual: { 青: 37 }, history: [], pending: false }
  })
  render(<App poems={poems} />)
  await screen.findByText('はな')
  expect(cloud.readPlayer).toHaveBeenCalledWith({ owner: 'user', player: 1 })
  click('対戦をはじめる')
  expect(screen.queryByText('暗記時間')).toBeNull()
  await act(async () => resume())
  await screen.findByText('暗記時間')
  expect(screen.getByText('Lv.37')).toBeTruthy()
})

it('起動時の同期に差分がなければ履歴を一度だけ読み、別端末で変更した時だけ再読込する', async () => {
  const profile = { owner: 'user', player: hana.id }
  const state: SyncReply = { levels: [{ color: '青', level: 7, at: 100 }], blocks: [], more: false }
  rows.set('players/1/sync', state)
  await cloud.openPlayer(profile)
  await cloud.synchronize(profile, async () => state)
  const read = vi.spyOn(cloud, 'readPlayer')
  const sync = vi.spyOn(cloud, 'synchronize')
  window.localStorage.setItem('karuta-player', String(hana.id))
  render(<App poems={poems} />)
  await screen.findByText('Lv.7')
  await waitFor(() => expect(sync).toHaveBeenCalledOnce())
  await act(async () => {
    await sync.mock.results[0].value
  })
  expect(read).toHaveBeenCalledTimes(1)
  state.levels = [{ color: '青', level: 14, at: 200 }]
  await act(async () => window.dispatchEvent(new Event('online')))
  await screen.findByText('Lv.14')
  expect(read).toHaveBeenCalledTimes(2)
})

it('家族の作成、手動レベルの保存、切り替え、再読み込み、ログアウトができる', async () => {
  const panel = await signedIn()
  fireEvent.click(panel.getByText('プロフィールを追加'))
  fireEvent.change(panel.getByRole('textbox'), { target: { value: 'ゆき' } })
  click('プロフィールを作る')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await screen.findByText('ゆき')
  expect(screen.getByRole('button', { name: 'おうちの設定', description: /ゆき/ })).toBeTruthy()
  click('レベルを上げる')
  expect(screen.getByText('Lv.2')).toBeTruthy()
  await waitFor(() => expect(rows.get('players/3/sync')?.levels[0]?.level).toBe(2))
  await open()
  await choose('そら')
  expect(await screen.findByText('Lv.1')).toBeTruthy()
  await open()
  await choose('ゆき')
  expect(await screen.findByText('Lv.2')).toBeTruthy()
  cleanup()
  render(<App poems={poems} />)
  await screen.findByText('ゆき')
  await open()
  await screen.findByText('同期済み')
  click('ログアウト')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect((await open()).getByRole('button', { name: 'Googleでログイン' })).toBeTruthy()
})

it('プロフィール作成時にログインが切れていたら、画面を更新せず再ログインできる', async () => {
  players = []
  const panel = await signedIn()
  await waitFor(() => expect(screen.queryByText('同期中…')).toBeNull())
  fireEvent.change(panel.getByRole('textbox'), { target: { value: 'さくら' } })
  requests.mockResolvedValueOnce(new Response(null, { status: 401 }))
  click('プロフィールを作る')
  await screen.findByRole('button', { name: 'Googleでログイン' })
  expect(players).toEqual([])
})

it('選択した子にだけゲスト記録を移し、サーバーで受け取ってからゲストに戻れる', async () => {
  await saveResult(answer)
  await signedIn()
  await choose('はな')
  await open()
  await screen.findByText('はなへ取り込む')
  click('はなへ取り込む')
  click('取り込む')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(await loadResults()).toEqual([])
  click('図鑑')
  expect(await screen.findByText('復習')).toBeTruthy()
  await open()
  click('ゲストに切り替える')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.queryByText('はな')).toBeNull()
  click('図鑑')
  expect(screen.queryByText('復習')).toBeNull()
})

it('取り込み確認の表示後に別タブで増えた記録は送信せずゲストに残す', async () => {
  await saveResult(answer)
  await signedIn()
  await choose('はな')
  await open()
  await screen.findByText('この端末に0試合・1問の記録があります。')
  click('はなへ取り込む')
  const added = { ...answer, id: 5, at: 2000 }
  await saveResult(added)
  click('取り込む')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(await loadResults()).toEqual([added])
  const saved = rows.get('players/1/sync')?.blocks[0].data
  expect(unpack(Buffer.from(saved ?? '', 'hex'))).toEqual([answer])
})

it('通信が切れても練習でき、復帰時に重複なく送信する', async () => {
  await signedIn()
  await choose('そら')
  offline = true
  click('練習')
  click('練習をはじめる')
  await screen.findByText('1 / 20 首目')
  click('あのふだ')
  click('練習をやめる')
  await open()
  await screen.findByText('同期できません')
  offline = false
  click('再試行')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(rows.get('players/2/sync')?.blocks).toHaveLength(1)
  await act(async () => window.dispatchEvent(new Event('online')))
  expect(rows.get('players/2/sync')?.blocks).toHaveLength(1)
})

it('プロフィールの削除でゲストに戻り、保護者のアカウントも削除できる', async () => {
  await signedIn()
  await choose('はな')
  await open()
  await screen.findByText('同期済み')
  click('プロフィールを削除')
  await confirm('削除')
  expect(players).toEqual([sora])
  await open()
  click('アカウントを削除')
  await confirm('アカウントを削除')
  expect(requests.mock.calls.some(([url]) => url === '/api/auth/delete-user')).toBe(true)
  expect((await open()).getByText('Googleでログイン')).toBeTruthy()
})

it('Googleの認証キャンセル後にはゲストで遊べる', async () => {
  window.history.replaceState(null, '', '/?loginError')
  render(<App poems={poems} />)
  expect(await screen.findByText(/ログインを完了できません/)).toBeTruthy()
  await open()
  click('このままゲストで遊ぶ')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(requests).not.toHaveBeenCalled()
})

it('保存していたログインが失効したらプロフィールの成績を表示しない', async () => {
  window.localStorage.setItem('karuta-player', '1')
  requests.mockResolvedValueOnce(Response.json(null))
  render(<App poems={poems} />)
  expect(await screen.findByText(/有効期限/)).toBeTruthy()
  expect(screen.queryByText('はな')).toBeNull()
  expect(window.localStorage.getItem('karuta-player')).toBeNull()
})

it('別タブのログアウトに合わせて選択したプロフィールを閉じる', async () => {
  await signedIn()
  await choose('はな')
  await act(async () =>
    window.dispatchEvent(new StorageEvent('storage', { key: 'karuta-player', newValue: null })),
  )
  expect(screen.queryByText('はな')).toBeNull()
  expect((await open()).getByText('Googleでログイン')).toBeTruthy()
})

it('ログアウト中に別タブから記録が増えたらログイン画面に戻り、未送信分は残す', async () => {
  await signedIn()
  await choose('はな')
  await open()
  await screen.findByText('同期済み')
  const profile = { owner: 'user', player: hana.id }
  vi.spyOn(remote, 'logout').mockImplementationOnce(async () => {
    await cloud.append(profile, answer)
  })
  click('ログアウト')
  await waitFor(() => expect(window.localStorage.getItem('karuta-player')).toBeNull())
  expect(await screen.findByText(/未送信/)).toBeTruthy()
  expect(screen.queryByText('はな')).toBeNull()
  expect((await cloud.readPlayer(profile)).history).toEqual([answer])
  expect((await open()).getByText('Googleでログイン')).toBeTruthy()
})

it('アカウント削除が確定したら処理中に増えた本人の記録も消し、ゲストは残す', async () => {
  await saveResult(answer)
  await signedIn()
  await choose('はな')
  await open()
  await screen.findByText('同期済み')
  const profile = { owner: 'user', player: hana.id }
  vi.spyOn(remote, 'logout').mockImplementationOnce(async () => {
    await cloud.append(profile, answer)
  })
  click('アカウントを削除')
  await confirm('アカウントを削除')
  await expect(cloud.readPlayer(profile)).rejects.toThrow()
  expect(await loadResults()).toEqual([answer])
})

it('別タブのログアウト後に切り替えの応答が届いても家族を再表示しない', async () => {
  await signedIn()
  await choose('はな')
  await open()
  await screen.findByText('同期済み')
  let resume!: () => void
  const pause = new Promise<void>((resolve) => {
    resume = resolve
  })
  const switching = vi.spyOn(cloud, 'synchronize').mockImplementationOnce(async () => {
    await pause
    return false
  })
  click('そら')
  await waitFor(() => expect(switching).toHaveBeenCalledOnce())
  await cloud.dropLocal('user')
  window.localStorage.removeItem('karuta-player')
  await act(async () => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'karuta-player', newValue: null }))
    resume()
    await switching.mock.results[0].value
  })
  expect(window.localStorage.getItem('karuta-player')).toBeNull()
  expect(screen.queryByText('そら')).toBeNull()
  expect(screen.getByRole('button', { name: 'おうちの設定', description: /保護者のログイン/ })).toBeTruthy()
})

it('家族に同期できない場合はエラーを示し、別の子の記録にはしない', async () => {
  await signedIn()
  await waitFor(() => expect(screen.queryByText('同期中…')).toBeNull())
  requests.mockResolvedValueOnce(new Response(null, { status: 401 }))
  click('はな')
  await screen.findByText(/同じアカウントでログイン/)
  expect(screen.queryByText('はな')).toBeNull()
})

it('アカウント削除の前にサーバーが再認証を求めたらログインし直す', async () => {
  await signedIn()
  await waitFor(() => expect(screen.queryByText('同期中…')).toBeNull())
  requests.mockResolvedValueOnce(new Response(null, { status: 400 }))
  click('アカウントを削除')
  await confirm('アカウントを削除')
  await waitFor(() => expect(location.hash).toBe('#google'))
})

it('練習中は通信を待たず、結果画面で3問をまとめて同期する', async () => {
  await signedIn()
  await choose('はな')
  click('練習')
  click('3枚だけ')
  click('練習をはじめる')
  for (let i = 1; i <= 3; i++) {
    await screen.findByText(`${i} / 3 首目`)
    click(`${screen.getByRole('heading').textContent}のふだ`)
    expect(rows.get('players/1/sync')?.blocks).toHaveLength(0)
    click(i === 3 ? '結果を見る' : '次の歌へ')
  }
  expect(screen.getByText('練習おつかれさま！')).toBeTruthy()
  await waitFor(() => expect(rows.get('players/1/sync')?.blocks).toHaveLength(1))
  const saved = rows.get('players/1/sync')?.blocks[0]?.data
  expect(unpack(Buffer.from(saved ?? '', 'hex'))).toHaveLength(3)
})

it('練習中にログインが失効しても回答を元の子に保存し、同じ家族での再ログイン後に再送する', async () => {
  await signedIn()
  await choose('そら')
  click('練習')
  click('練習をはじめる')
  await screen.findByText('1 / 20 首目')
  requests.mockResolvedValueOnce(new Response(null, { status: 401 }))
  await act(async () => window.dispatchEvent(new Event('online')))
  await screen.findByText(/同じアカウントでログイン/)
  click('あのふだ')
  click('練習をやめる')
  await waitFor(async () =>
    expect((await cloud.readPlayer({ owner: 'user', player: 2 })).history).toHaveLength(1),
  )
  expect(await loadResults()).toEqual([])
  expect(screen.queryByText('そら')).toBeNull()
  cleanup()
  await signedIn()
  await waitFor(() => expect(rows.get('players/2/sync')?.blocks).toHaveLength(1))
})

it('起動時に削除済みの子が未同期でも選択中の子を保ち、そのまま同期を完了する', async () => {
  const removed = { owner: 'user', player: hana.id }
  const active = { owner: 'user', player: sora.id }
  for (const profile of [removed, active]) {
    await cloud.openPlayer(profile)
    await cloud.append(profile, answer)
  }
  players = [sora]
  window.localStorage.setItem('karuta-player', String(sora.id))
  render(<App poems={poems} />)
  await waitFor(async () => expect(await cloud.unsent(active.owner)).toEqual([]))
  await expect(cloud.readPlayer(removed)).rejects.toThrow()
  expect(rows.get('players/2/sync')?.blocks).toHaveLength(1)
  expect(window.localStorage.getItem('karuta-player')).toBe(String(sora.id))
  expect(screen.getByText('そら')).toBeTruthy()
})

it('別端末で削除したプロフィールは閉じ、別の子の同期とログアウトを続けられる', async () => {
  await signedIn()
  await choose('はな')
  players = [sora]
  requests.mockResolvedValueOnce(new Response(null, { status: 404 }))
  await act(async () => window.dispatchEvent(new Event('online')))
  await screen.findByText(/プロフィールは削除されました/)
  await open()
  expect(screen.queryByText('はな')).toBeNull()
  await choose('そら')
  await open()
  await screen.findByText('同期済み')
  click('ログアウト')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

it.each([
  [new Response(null, { status: 409 }), 'プロフィールは6人までです。'],
  [new Response(null, { status: 503 }), 'サーバーで処理できませんでした。'],
  [new Response('<html>'), 'この環境ではログインを利用できません。'],
])('サーバーが応答できない場合に理由を伝える %#', async (response, message) => {
  render(<App poems={poems} />)
  await open()
  requests.mockResolvedValueOnce(response)
  click('Googleでログイン')
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(message))
})
