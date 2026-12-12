import { useEffect, useEffectEvent, useRef, useState, lazy, Suspense } from 'react'
import { CircleUserRound, CloudOff, RefreshCw } from 'lucide-react'
import { avatars, type FamilyAction, type FamilyUser, type SyncStatus } from './familyTypes'
import { type Profile, dropLocal, importGuest, openPlayer, synchronize, unsent } from './cloud'
import {
  createPlayer,
  deletePlayer,
  exchange,
  family,
  login,
  LoginRequired,
  logout,
  PlayerRemoved,
} from './remote'
import { battles, loadResults } from './records'
import s from './Lobby.module.css'

const Family = lazy(() => import('./Family').then((module) => ({ default: module.Family })))
const selectedKey = 'karuta-player'
function storedPlayer() {
  try {
    return localStorage.getItem(selectedKey)
  } catch {
    return null
  }
}

export function useFamily() {
  const [user, setUser] = useState<FamilyUser | null>(null)
  const [profile, setProfile] = useState<Profile>()
  const [checking, setChecking] = useState(
    () => new URLSearchParams(location.search).has('family') || !!storedPlayer(),
  )
  const [opened, setOpened] = useState(false)
  const [notice, setNotice] = useState('')
  const [guest, setGuest] = useState({ games: 0, answers: 0 })
  const [status, setStatus] = useState<SyncStatus>('ready')
  const timer = useRef<number>(undefined)
  const active = user?.players.find((p) => p.id === profile?.player)
  const running = useRef(Promise.resolve())
  const writing = useRef(Promise.resolve())
  const playing = useRef(false)

  function select(next: FamilyUser | null, selected?: Profile) {
    window.clearTimeout(timer.current)
    timer.current = undefined
    setUser(next)
    setProfile(selected)
    setStatus('ready')
    if (next) localStorage.setItem(selectedKey, String(selected?.player ?? 0))
    else localStorage.removeItem(selectedKey)
  }

  async function refresh(account: FamilyUser, selected?: Profile) {
    window.clearTimeout(timer.current)
    timer.current = undefined
    setStatus('pending')
    const run = running.current
      .catch(() => {})
      .then(async () => {
        await writing.current
        const owner = account.id
        const pending = new Set(await unsent(owner))
        if (selected) pending.add(selected.player)
        for (const player of pending) {
          await synchronize({ owner, player }, (body) => exchange(owner, player, body))
        }
      })
    running.current = run
    try {
      await run
      if (running.current === run) {
        // ホームでのみIndexedDBを読み直す。表示中の対戦・練習は継続する。
        setProfile((current) => current && { ...current })
        if (timer.current === undefined) setStatus('ready')
        setNotice('')
      }
    } catch (error) {
      if (running.current === run) {
        setStatus('offline')
        if (error instanceof PlayerRemoved) {
          const latest = await family()
          if (latest?.id === account.id && !latest.players.some((p) => p.id === error.player)) {
            await dropLocal(account.id, error.player)
            select(latest, profile?.player === error.player ? undefined : profile)
            setNotice(error.message)
          }
        } else if (error instanceof LoginRequired) {
          // 対戦・練習中はプレイヤーを固定し、未送信の記録は本人の再ログインを待つ。
          select(null, playing.current ? profile : undefined)
          setNotice('記録を同期するには、同じアカウントでログインしてください。')
        }
      }
      throw error
    }
  }

  function schedule(delay: number, save?: Promise<void>) {
    if (!user) return
    if (save) writing.current = save
    setStatus('pending')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      void refresh(user, profile).catch(() => {})
    }, delay)
  }

  function startGame() {
    playing.current = true
  }

  function endGame() {
    playing.current = false
    if (!profile) return
    if (user) schedule(0)
    else select(null)
  }

  function show() {
    setOpened(true)
    void loadResults()
      .then((entries) => {
        const games = battles(entries).length
        setGuest({ games, answers: entries.length - games })
      })
      .catch(() => setNotice('この端末の記録を読み込めませんでした。'))
    if (user && status === 'pending') schedule(0)
  }

  const restore = useEffectEvent(async (signal: AbortSignal) => {
    const query = new URLSearchParams(location.search)
    if (query.has('loginError')) {
      history.replaceState(null, '', location.pathname)
      setNotice('Googleでのログインを完了できませんでした。')
    }
    if (!checking) return
    history.replaceState(null, '', location.pathname)
    try {
      const saved = await family()
      if (signal.aborted) return
      if (!saved) {
        select(null)
        setNotice('ログインの有効期限が切れました。再度ログインしてください。')
        return
      }
      const player = saved.players.find((p) => p.id === Number(storedPlayer()))
      const target = player && { owner: saved.id, player: player.id }
      if (target) await openPlayer(target)
      if (signal.aborted) return
      select(saved, target)
      if (query.has('family')) show()
      void refresh(saved, target).catch(() => {})
    } catch {
      setNotice('ログインを確認できなかったため、ゲストで開きました。')
    } finally {
      if (!signal.aborted) setChecking(false)
    }
  })

  useEffect(() => {
    const controller = new AbortController()
    void restore(controller.signal)
    return () => controller.abort()
  }, [])

  const refreshOnReturn = useEffectEvent(() => {
    if (!document.hidden) schedule(0)
  })
  const reset = useEffectEvent((event: StorageEvent) => {
    if (event.key === selectedKey && !event.newValue) select(null)
  })
  useEffect(() => {
    if (!user) return
    window.addEventListener('storage', reset)
    window.addEventListener('online', refreshOnReturn)
    document.addEventListener('visibilitychange', refreshOnReturn)
    return () => {
      window.clearTimeout(timer.current)
      window.removeEventListener('storage', reset)
      window.removeEventListener('online', refreshOnReturn)
      document.removeEventListener('visibilitychange', refreshOnReturn)
    }
  }, [user])

  async function act(action: FamilyAction) {
    if (action.type === 'login') return login()
    if (!user) return
    try {
      await manage(user, action)
    } catch (error) {
      if (error instanceof LoginRequired) select(null)
      throw error
    }
  }

  async function manage(user: FamilyUser, action: FamilyAction) {
    const owner = user.id
    if (action.type === 'guest') {
      if (profile) await refresh(user, profile)
      select(user)
    } else if (action.type === 'refresh') {
      await refresh(user, profile)
    } else if (action.type === 'select' || action.type === 'add') {
      let next = user
      let player: number
      if (action.type === 'add') {
        const added = await createPlayer(owner, action.name, action.avatar)
        next = { ...user, players: [...user.players, added] }
        setUser(next)
        player = added.id
      } else player = action.id
      const target = { owner, player }
      await openPlayer(target)
      await refresh(next, target)
      select(next, target)
    } else if (action.type === 'import' && profile && profile.player === action.id) {
      await importGuest(profile)
      await refresh(user, profile)
      setGuest({ games: 0, answers: 0 })
    } else if (action.type === 'delete' && profile && profile.player === action.id) {
      await refresh(user, profile)
      await deletePlayer(owner, action.id)
      await dropLocal(owner, action.id)
      select({ ...user, players: user.players.filter((p) => p.id !== action.id) })
    } else if (action.type === 'signout' || action.type === 'deleteAccount') {
      await refresh(user, profile)
      try {
        await logout(owner, action.type === 'deleteAccount')
      } catch (error) {
        if (error instanceof LoginRequired) return login()
        throw error
      }
      await dropLocal(owner)
      select(null)
    }
  }

  const accountName = active?.name ?? (user ? '家族のプロフィール' : '保護者のログイン')
  const syncInfo = status === 'offline' ? '未同期' : status === 'pending' ? '同期中' : ''
  const button = (
    <button
      type="button"
      className={s.family}
      aria-label="おうちの設定"
      aria-haspopup="dialog"
      aria-description={`${accountName} ${syncInfo}`.trim()}
      title={accountName}
      onClick={show}
    >
      {active ? <b aria-hidden="true">{avatars[active.avatar].icon}</b> : <CircleUserRound size={22} />}
      <span>{active?.name ?? (user ? '家族' : 'ログイン')}</span>
      {status === 'offline' && <CloudOff aria-label="未同期" size={16} />}
      {status === 'pending' && <RefreshCw aria-label="同期中" size={14} />}
    </button>
  )
  const dialog = opened && (
    <Suspense fallback={<div className="warning">設定を開いています…</div>}>
      <Family {...{ user, active, status, guest, act }} close={() => setOpened(false)} />
    </Suspense>
  )
  return { profile, checking, button, dialog, schedule, notice, startGame, endGame }
}
