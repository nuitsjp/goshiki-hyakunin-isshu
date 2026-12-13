import { storedVoice, voiceKey, type Voice } from './voices'
import { useEffect, useEffectEvent, useRef, useState, lazy, Suspense } from 'react'
import { Settings, CloudOff, RefreshCw } from 'lucide-react'
import { avatars, type FamilyAction, type FamilyUser, type SyncStatus } from './familyTypes'
import { type Profile, dropLocal, guestSummary, importGuest, openPlayer, synchronize, unsent } from './cloud'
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
import s from './Lobby.module.css'

const Family = lazy(() => import('./Family').then((module) => ({ default: module.Family })))
const selectedKey = 'karuta-player'
const emptyGuest = { games: 0, answers: 0, through: 0 }
function storedPlayer() {
  try {
    return localStorage.getItem(selectedKey)
  } catch {
    return null
  }
}

export function useFamily() {
  const [voice, setVoice] = useState(storedVoice)
  function changeVoice(value: Voice) {
    setVoice(value)
    try {
      localStorage.setItem(voiceKey, value)
    } catch {
      setNotice('このブラウザーでは読み手の設定を保存できません。')
    }
  }
  const [user, setUser] = useState<FamilyUser | null>(null)
  const [profile, setProfile] = useState<Profile>()
  const [checking, setChecking] = useState(
    () => new URLSearchParams(location.search).has('family') || !!storedPlayer(),
  )
  const [opened, setOpened] = useState(false)
  const [notice, setNotice] = useState('')
  const [guest, setGuest] = useState(emptyGuest)
  const [status, setStatus] = useState<SyncStatus>('ready')
  const timer = useRef<number>(undefined)
  const active = user?.players.find((p) => p.id === profile?.player)
  const running = useRef(Promise.resolve())
  const writing = useRef(Promise.resolve())
  const playing = useRef(false)
  // 通信中に別タブでログアウトした場合、古い応答で家族を開き直さない。
  const session = useRef<{ profile?: Profile } | null>(null)

  function select(next: FamilyUser | null, selected?: Profile) {
    session.current = next && { profile: selected }
    window.clearTimeout(timer.current)
    timer.current = undefined
    setUser(next)
    setProfile(selected)
    setStatus('ready')
    if (next) localStorage.setItem(selectedKey, String(selected?.player ?? 0))
    else localStorage.removeItem(selectedKey)
  }

  function signedIn() {
    if (!session.current) throw new LoginRequired('もう一度ログインしてください。')
    return session.current
  }

  async function refresh(account: FamilyUser, selected?: Profile, returning = false) {
    signedIn()
    window.clearTimeout(timer.current)
    timer.current = undefined
    setStatus('pending')
    let latest = account
    let removed: PlayerRemoved | undefined
    const run = running.current
      .catch(() => {})
      .then(async () => {
        await writing.current
        const owner = account.id
        const pending = new Set(await unsent(owner))
        if (selected) pending.add(selected.player)
        for (const player of pending) {
          signedIn()
          try {
            const changed = await synchronize({ owner, player }, (body) => exchange(owner, player, body))
            // 復帰時には別タブが既にIndexedDBへ反映した変更も読み直す。
            if (changed || returning)
              setProfile((current) => (current?.player === player ? { ...current } : current))
          } catch (error) {
            if (!(error instanceof PlayerRemoved)) throw error
            const saved = await family()
            if (saved?.id !== owner) throw new LoginRequired('もう一度ログインしてください。')
            if (saved.players.some((p) => p.id === player)) throw error
            // 別端末での削除を確認できた子だけを除き、他の子の送信は続ける。
            await dropLocal(owner, player)
            latest = saved
            removed = error
            if (signedIn().profile?.player === player) select(latest)
            else setUser(latest)
            setNotice(error.message)
          }
        }
      })
    running.current = run
    try {
      await run
      signedIn()
      if (running.current === run) {
        if (timer.current === undefined) setStatus('ready')
        if (!removed) setNotice('')
      }
    } catch (error) {
      if (running.current === run && session.current) {
        setStatus('offline')
        if (error instanceof LoginRequired) {
          // 対戦・練習中はプレイヤーを固定し、未送信の記録は本人の再ログインを待つ。
          select(null, playing.current ? session.current.profile : undefined)
          setNotice('記録を同期するには、同じアカウントでログインしてください。')
        }
      }
      throw error
    }
    if (removed && selected && !latest.players.some((p) => p.id === selected.player)) throw removed
    return latest
  }

  function schedule(delay: number, save?: Promise<void>, returning = false) {
    if (!user) return
    if (save) writing.current = save
    setStatus('pending')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      void refresh(user, profile, returning).catch(() => {})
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
    setGuest(emptyGuest)
    void guestSummary()
      .then(setGuest)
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
    return () => {
      session.current = null
      controller.abort()
    }
  }, [])

  const refreshOnReturn = useEffectEvent((event: Event) => {
    if (!document.hidden) schedule(0, undefined, event.type === 'visibilitychange')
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
      if (!session.current) return
      if (error instanceof LoginRequired) select(null)
      throw error
    }
  }

  async function manage(user: FamilyUser, action: FamilyAction) {
    const owner = user.id
    if (action.type === 'guest') {
      select(profile ? await refresh(user, profile) : user)
    } else if (action.type === 'refresh') {
      await refresh(user, profile)
    } else if (action.type === 'select' || action.type === 'add') {
      let next = user
      let player: number
      if (action.type === 'add') {
        const added = await createPlayer(owner, action.name, action.avatar)
        signedIn()
        next = { ...user, players: [...user.players, added] }
        setUser(next)
        player = added.id
      } else player = action.id
      const target = { owner, player }
      await openPlayer(target)
      select(await refresh(next, target), target)
    } else if (action.type === 'import' && profile && profile.player === action.id) {
      await importGuest(profile, guest.through)
      await refresh(user, profile)
      setGuest(emptyGuest)
    } else if (action.type === 'delete' && profile && profile.player === action.id) {
      const latest = await refresh(user, profile)
      await deletePlayer(owner, action.id)
      await dropLocal(owner, action.id)
      signedIn()
      select({ ...latest, players: latest.players.filter((p) => p.id !== action.id) })
    } else if (action.type === 'signout' || action.type === 'deleteAccount') {
      await refresh(user, profile)
      const deleting = action.type === 'deleteAccount'
      try {
        await logout(owner, deleting)
      } catch (error) {
        if (error instanceof LoginRequired) return login()
        throw error
      }
      select(null)
      try {
        await dropLocal(owner, deleting ? 'account' : undefined)
      } catch {
        setNotice(
          deleting
            ? 'アカウントは削除されましたが、この端末の記録を消せませんでした。'
            : 'この端末に記録が残っています。未送信の記録は同じアカウントで再ログインして同期してください。',
        )
      }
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
      title={`おうちの設定（${accountName}）`}
      onClick={show}
    >
      {active ? <b aria-hidden="true">{avatars[active.avatar].icon}</b> : <Settings size={22} />}
      <span>{active?.name ?? '設定'}</span>
      {status === 'offline' && <CloudOff aria-label="未同期" size={16} />}
      {status === 'pending' && <RefreshCw aria-label="同期中" size={14} />}
    </button>
  )
  const dialog = opened && (
    <Suspense fallback={<div className="warning">設定を開いています…</div>}>
      <Family {...{ user, active, status, guest, act, voice, changeVoice }} close={() => setOpened(false)} />
    </Suspense>
  )
  return { voice, profile, checking, button, dialog, schedule, notice, startGame, endGame }
}
