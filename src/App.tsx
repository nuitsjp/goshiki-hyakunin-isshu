import { lazy, Suspense, startTransition, useEffect, useLayoutEffect, useRef, useState, useMemo } from 'react'
import { Lobby, type Manual, type Selection } from './Lobby'
import { Arena } from './Arena'
import { Results } from './Study'
import { Practice } from './Practice'
import { Missions, useDaily } from './Collection'
import kira from './data/timing-kira.json'
import ludo from './data/timing-ludo.json'
import nanami from './data/timing-nanami.json'
import { Reader } from './sound'
import { loadResults, saveResult, type Entry, type Result } from './records'
import { recommend } from './recommend'
import { book } from './progress'
import { colors, type Color, type Poem } from './game'
import { append, changeLevel, readPlayer } from './cloud'
import { useFamily } from './useFamily'

const ExtraPlay = lazy(() => import('./ExtraPlay').then((m) => ({ default: m.ExtraPlay })))
type Screen =
  | 'home'
  | 'loading'
  | 'saving'
  | 'error'
  | { reader: Reader; level: number; automatic: boolean }
  | { result: Result }

const levelKey = (color: Color) => `karuta-level-${color}`

function PracticeProgress({ cards, history }: { cards: Poem[]; history: Entry[] }) {
  const plan = useDaily(cards, history)
  const marks = book(cards, history)
  return (
    <>
      <p>
        <span>星がついた札 {marks.filter((m) => m.stars > 0).length}枚</span>　
        <span>覚えた札 {marks.filter((m) => m.stars >= 2).length}枚</span>
      </p>
      <Missions plan={plan} />
    </>
  )
}

export function App({ poems }: { poems: Poem[] }) {
  const family = useFamily()
  if (family.checking)
    return (
      <main className="message" role="status">
        ログインを確認しています…
      </main>
    )
  return (
    <>
      {family.notice && (
        <div className="warning" role="alert">
          {family.notice}
        </div>
      )}
      <Play key={family.profile?.player ?? 'guest'} poems={poems} family={family} />
      {family.dialog}
    </>
  )
}

const timings = { kira, ludo, nanami }

function Play({ poems: originals, family }: { poems: Poem[]; family: ReturnType<typeof useFamily> }) {
  const { profile, schedule, voice: speaker } = family
  const rankingId = profile ? `${profile.owner}:${profile.player}` : 'guest'
  const poems = useMemo(
    () =>
      speaker === 'fola' ? originals : originals.map((p) => ({ ...p, timing: timings[speaker][p.id - 1] })),
    [originals, speaker],
  )
  const [screen, setScreen] = useState<Screen>('home')
  const [selection, setSelection] = useState<Selection>({ mode: 'battle', color: '青' })
  const restoring = useRef<Promise<{ history: Entry[]; manual?: Manual; version?: number }> | null>(null)
  const [history, setHistory] = useState<Entry[]>([])
  const [manual, setManual] = useState<Manual>({})
  const [muted, setMuted] = useState(false)
  const [storageProblem, setStorageProblem] = useState(false)
  const session = typeof screen === 'object' && 'reader' in screen ? screen : undefined
  const reader = session?.reader
  const cards = poems.filter((card) => card.color === selection.color)
  const atHome = screen === 'home'
  const edited = useRef(0)

  // ホームを操作できるようになる前に読み込みを開始し、最初の対戦まで結果を保持する。
  useLayoutEffect(() => {
    if (!profile || !atHome) return
    let active = true
    const before = edited.current
    restoring.current = readPlayer(profile)
      .then((saved) => {
        if (active) {
          setHistory(saved.history)
          if (before === edited.current) setManual(saved.manual)
        }
        return { history: saved.history, manual: saved.manual, version: before }
      })
      .catch(() => {
        setStorageProblem(true)
        return { history: [] }
      })
    return () => {
      active = false
    }
  }, [profile, atHome])

  useLayoutEffect(() => {
    if (profile) return
    try {
      const levels: Manual = {}
      for (const color of colors) {
        const level = Number(window.localStorage.getItem(levelKey(color)))
        if (Number.isInteger(level) && level >= 1 && level <= 100) levels[color] = level
      }
      setManual(levels)
    } catch {
      setStorageProblem(true)
    }
    restoring.current = loadResults()
      .then((history) => ({ history }))
      .catch(() => {
        setStorageProblem(true)
        return { history: [] }
      })
    void restoring.current.then((saved) => setHistory(saved.history))
  }, [profile])

  useEffect(
    () => () => {
      reader?.close()
    },
    [reader],
  )

  function setLevel(color: Color, level?: number) {
    setManual({ ...manual, [color]: level })
    if (profile) {
      edited.current++
      schedule(
        500,
        changeLevel(profile, color, level).catch(() => setStorageProblem(true)),
      )
      return
    }
    try {
      if (level === undefined) window.localStorage.removeItem(levelKey(color))
      else window.localStorage.setItem(levelKey(color), String(level))
    } catch {
      setStorageProblem(true)
    }
  }

  async function start(request: Selection) {
    family.startGame()
    const saved = restoring.current
    restoring.current = null
    setSelection(request)
    setScreen('loading')
    let voice: Reader | undefined
    try {
      voice = new Reader(speaker)
      voice.mute(muted)
      await voice.resume()
      const restored = saved ? await saved : undefined
      const current = restored?.history ?? history
      const levels = restored?.version === edited.current ? restored.manual : undefined
      const fixed = (levels ?? manual)[request.color]
      if (restored) setHistory(current)
      if (levels) setManual(levels)
      const level =
        fixed ??
        recommend(
          poems.filter((card) => card.color === request.color),
          current,
        )
      // 開始操作への応答を優先し、20枚の配札は中断できる更新にする。
      const next = { reader: voice, level, automatic: fixed === undefined }
      startTransition(() => setScreen(next))
    } catch {
      voice?.close()
      setScreen('error')
    }
  }

  function record(entry: Entry) {
    setHistory((current) => [entry, ...current])
    if (profile) {
      const saved = append(profile, entry).catch(() => setStorageProblem(true))
      schedule('rounds' in entry ? 0 : 15000, saved)
      return saved
    }
    return saveResult(entry).catch(() => setStorageProblem(true))
  }

  async function finish(match: Result, automatic: boolean) {
    const result = { ...match, at: Date.now(), automatic }
    setScreen('saving')
    await record(result)
    setScreen({ result })
  }

  function toggle() {
    reader?.mute(!muted)
    setMuted(!muted)
  }

  function home() {
    family.endGame()
    setScreen('home')
  }

  function view() {
    if (screen === 'home') {
      return (
        <Lobby
          rankingId={rankingId}
          account={family.button}
          player={!!profile}
          initial={selection}
          start={start}
          history={history}
          manual={manual}
          setLevel={setLevel}
          poems={poems}
          muted={muted}
          toggle={toggle}
        />
      )
    }
    if (screen === 'saving')
      return (
        <main className="message" role="status">
          成績を保存しています…
        </main>
      )
    if (screen === 'loading')
      return (
        <main className="message" role="status">
          <img src="/fan.svg" alt="" width="64" />
          読み上げを準備しています…
        </main>
      )
    if (screen === 'error')
      return (
        <main className="message">
          <p role="alert">音声を再生できませんでした。端末の設定を確認してください。</p>
          <button type="button" className="secondary" onClick={home}>
            ホームに戻る
          </button>
        </main>
      )
    const color = selection.color
    const battle = () => start({ mode: 'battle', color })
    if ('result' in screen) {
      return (
        <Results
          result={screen.result}
          cards={cards}
          history={history.slice(1)}
          nextLevel={manual[color] ?? recommend(cards, history)}
          home={home}
          repeat={battle}
          study={(ids) => start({ color, mode: 'practice', ids })}
        />
      )
    }
    const props = { reader: screen.reader, muted, toggle, exit: home, cards }
    if (selection.adventure)
      return (
        <Suspense fallback={<p className="message">あそびを準備中…</p>}>
          <ExtraPlay
            {...props}
            adventure={selection.adventure}
            history={history}
            record={record}
            level={screen.level}
            complete={() => schedule(0)}
          />
        </Suspense>
      )
    return selection.mode === 'battle' ? (
      <Arena {...props} level={screen.level} done={(match) => finish(match, screen.automatic)} />
    ) : (
      <Practice
        {...props}
        rankingId={rankingId}
        reverse={selection.reverse}
        ids={selection.ids}
        onAnswer={record}
        onComplete={() => schedule(0)}
        battle={battle}
      >
        {!selection.reverse && <PracticeProgress cards={cards} history={history} />}
      </Practice>
    )
  }

  return (
    <>
      {storageProblem && !reader && (
        <div role="alert" className="warning">
          このブラウザーでは成績やレベル設定の読み込みか保存に失敗しました。
        </div>
      )}
      {view()}
    </>
  )
}
