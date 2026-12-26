import {
  useTransition,
  useCallback,
  lazy,
  Suspense,
  useState,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  QrCode,
  Swords,
  Dices,
  Trophy,
  Volume2,
  VolumeX,
  X,
  LibraryBig,
  Minus,
  Plus,
} from 'lucide-react'
import { type Color, colors, type Poem, rival } from './game'
import { type Entry, battles, practiceSummary, summarize } from './records'
import { recommend } from './recommend'
import { book, daily, reviewIds } from './progress'
import { Collection, Missions, useDaily } from './Collection'
import s from './Lobby.module.css'
import { Ranking } from './Ranking'

import type { Adventure } from './outings'
const PlayMenu = lazy(() => import('./PlayMenu').then((m) => ({ default: m.PlayMenu })))
export type Selection = {
  mode: 'battle' | 'practice' | 'play'
  color: Color
  ids?: number[]
  reverse?: boolean
  adventure?: Adventure
}
type Settings = { muted: boolean; toggle: () => void }
export type Manual = Partial<Record<Color, number>>
type Props = Settings & {
  rankingId?: string
  account?: ReactNode
  player?: boolean
  initial: Selection
  history: Entry[]
  poems: Poem[]
  manual: Manual
  setLevel: (color: Color, level?: number) => void
  start: (choice: Selection) => void | Promise<void>
}

export function SoundButton({ muted, toggle }: Settings) {
  return (
    <button type="button" className="icon" aria-label={muted ? '音を出す' : '音を消す'} onClick={toggle}>
      {muted ? <VolumeX /> : <Volume2 />}
    </button>
  )
}

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const modal = ref.current as HTMLDialogElement
    modal.showModal()
    return () => modal.close()
  }, [])
  return (
    <dialog aria-labelledby="modal-title" onCancel={close} ref={ref}>
      <button type="button" className="icon close" aria-label="閉じる" onClick={close}>
        <X />
      </button>
      <h2 id="modal-title">{title}</h2>
      {children}
    </dialog>
  )
}

const tabs = [
  { id: 'battle', label: '対戦', icon: Swords },
  { id: 'practice', label: '練習', icon: BookOpen },
  { id: 'play', label: 'あそぶ', icon: Dices },
  { id: 'book', label: '図鑑', icon: LibraryBig },
  { id: 'stats', label: '成績', icon: Trophy },
] as const

function StartButton({ battle, begin }: { battle: boolean; begin: () => void | Promise<void> }) {
  const [pending, start] = useTransition()
  return (
    <button type="button" className="primary" disabled={pending} onClick={() => start(begin)}>
      {battle ? '対戦をはじめる' : '練習をはじめる'}
      <ArrowRight />
    </button>
  )
}

function Rival({ level, manual, change }: { level: number; manual: boolean; change: (n?: number) => void }) {
  const { known } = rival(level)
  return (
    <div className={s.rival}>
      <img src="/usagi.webp" alt="" width="76" height="76" />
      <div className={s.profile}>
        <div>
          <b>うたちゃん</b>
          <span aria-live="polite">Lv.{level}</span>
        </div>
        <p>{known ? `${known}枚覚えたよ！` : 'いっしょに覚えよう！'}</p>
      </div>
      <button
        className={s.auto}
        type="button"
        role="switch"
        aria-label="おまかせ"
        aria-checked={!manual}
        onClick={() => change(manual ? undefined : level)}
      >
        <span />
        おまかせ
      </button>
      <div className={s.slider}>
        <button
          type="button"
          aria-label="レベルを下げる"
          disabled={level === 1}
          onClick={() => change(level - 1)}
        >
          <Minus size={20} />
        </button>
        <input
          type="range"
          min={1}
          max={100}
          step={1}
          aria-label="相手のレベル"
          value={level}
          onChange={(e) => change(Number(e.currentTarget.value))}
        />
        <button
          type="button"
          aria-label="レベルを上げる"
          disabled={level === 100}
          onClick={() => change(level + 1)}
        >
          <Plus size={20} />
        </button>
      </div>
    </div>
  )
}

function PracticeRows({ history, poems, start }: Pick<Props, 'history' | 'poems' | 'start'>) {
  function quick(color: Color) {
    const cards = poems.filter((p) => p.color === color)
    start({ mode: 'practice', color, ids: daily(cards, history, Date.now()).quick })
  }
  return (
    <div className={s.table}>
      {colors.map((color, i) => {
        const { count, correct, previous } = practiceSummary(history, color)
        return (
          <fieldset className={s.practiceRow} key={color} aria-label={`${color}の練習成績`}>
            <div className={s.set}>
              <span className={s.print} style={{ backgroundPositionX: `${i * 25}%` }} />
              {color}
            </div>
            {count ? (
              <div className={s.accuracy}>
                <strong>{Math.round((100 * correct) / count)}%</strong>
                <span>
                  {correct} / {count}問
                </span>
                <progress value={correct} max={count} aria-label={`${color}のヒントなし正解率`} />
                {previous !== null && <small>前の10問は{previous * 10}%</small>}
              </div>
            ) : (
              <span className={s.empty}>まだ記録なし</span>
            )}
            <button type="button" aria-label={`${color}を3枚練習`} onClick={() => quick(color)}>
              3枚練習 <ChevronRight size={17} />
            </button>
          </fieldset>
        )
      })}
    </div>
  )
}

export function Lobby({
  initial,
  history,
  poems,
  manual,
  setLevel,
  start,
  muted,
  toggle,
  account,
  rankingId,
  player,
}: Props) {
  const [page, setPage] = useState<(typeof tabs)[number]['id']>(initial.mode)
  const [topic, setTopic] = useState<Adventure['kind'] | 'scroll' | undefined>(initial.adventure?.kind)
  const [color, setColor] = useState(initial.color)
  const [group, setGroup] = useState<'all' | 'quick' | 'weak'>('all')
  const [help, setHelp] = useState(false)
  const [share, setShare] = useState(false)
  const [reverse, setReverse] = useState(initial.reverse ?? false)
  const [ranking, setRanking] = useState(false)
  const [practiceStats, setPracticeStats] = useState(false)
  const cards = useMemo(() => poems.filter((card) => card.color === color), [poems, color])
  const suggested = useMemo(() => recommend(cards, history), [cards, history])
  const level = manual[color] ?? suggested
  const marks = useMemo(() => book(poems, history), [poems, history])
  const weak = useMemo(() => reviewIds(marks.filter((m) => m.card.color === color)), [marks, color])
  const selectedGroup = group === 'weak' && !weak.length ? 'all' : group
  const plan = useDaily(cards, history)
  const battle = page === 'battle'
  const results = useMemo(() => battles(history), [history])
  const study = (ids: number[]) => start({ mode: 'practice', color, ids })
  const choose = useCallback((name: Color) => {
    setColor(name)
    setGroup('all')
  }, [])
  function begin() {
    if (battle) return start({ color, mode: 'battle' })
    else if (selectedGroup === 'all') start({ color, mode: 'practice', reverse: reverse || undefined })
    else study(selectedGroup === 'weak' ? weak : plan.quick)
  }
  const header = useMemo(
    () => (
      <header className={s.header}>
        <div className={s.brand}>
          <img src="/fan.svg" width="46" height="40" alt="" />
          かるた日和
        </div>
        <nav className={s.tabs} aria-label="モード">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              type="button"
              key={id}
              aria-current={page === id ? 'page' : undefined}
              onClick={() => {
                setTopic(undefined)
                setPage(id)
              }}
            >
              <Icon size={20} />
              {label}
            </button>
          ))}
        </nav>
        <div className={s.tools}>
          {account}
          <button
            type="button"
            className={s.share}
            aria-label="共有"
            title="共有"
            onClick={() => setShare(true)}
          >
            <QrCode size={22} />
            <span>共有</span>
          </button>
          <button type="button" className={s.help} aria-label="遊び方" onClick={() => setHelp(true)}>
            <CircleHelp size={21} />
            <span>遊び方</span>
          </button>
          <SoundButton muted={muted} toggle={toggle} />
        </div>
      </header>
    ),
    [page, account, muted, toggle],
  )
  const colorPicker = useMemo(
    () => (
      <fieldset>
        <legend>札の色</legend>
        <div className={s.colors}>
          {colors.map((name, i) => (
            <button type="button" key={name} aria-pressed={color === name} onClick={() => choose(name)}>
              <span className={s.print} style={{ backgroundPositionX: `${i * 25}%` }}>
                {color === name && <Check size={22} strokeWidth={3} />}
              </span>
              {name}
            </button>
          ))}
        </div>
      </fieldset>
    ),
    [color, choose],
  )
  return (
    <div className={s.lobby}>
      {header}
      {page === 'play' ? (
        <Suspense fallback={<p className="message">あそびを準備中…</p>}>
          <PlayMenu
            key={topic}
            initial={topic}
            color={color}
            marks={marks}
            history={history}
            choose={choose}
            start={start}
          />
        </Suspense>
      ) : page === 'book' ? (
        <Collection
          openScroll={() => {
            setTopic('scroll')
            setPage('play')
          }}
          color={color}
          marks={marks}
          choose={choose}
          study={study}
        />
      ) : page === 'stats' ? (
        <main className={s.stats}>
          <h1>{practiceStats ? '練習成績' : '対戦成績'}</h1>
          <fieldset className={s.records} aria-label="成績の種類">
            <button type="button" aria-pressed={!practiceStats} onClick={() => setPracticeStats(false)}>
              対戦の記録
            </button>
            <button type="button" aria-pressed={practiceStats} onClick={() => setPracticeStats(true)}>
              練習の記録
            </button>
          </fieldset>
          <p>
            {practiceStats
              ? '最近の10問で、ヒントなしで正解した割合です。'
              : '勝てた相手の最高レベルを色ごとに記録します。'}
            {player ? '成績は選んだプロフィールに同期します。' : '成績はこのブラウザーに保存されます。'}
          </p>
          {practiceStats ? (
            <PracticeRows history={history} poems={poems} start={start} />
          ) : (
            <>
              <div className={s.table}>
                {colors.map((name, i) => {
                  const row = summarize(results, name)
                  const ids = reviewIds(marks.filter((m) => m.card.color === name))
                  return (
                    <div key={name} className={s.row}>
                      <div className={s.set}>
                        <span className={s.print} style={{ backgroundPositionX: `${i * 25}%` }} />
                        {name}
                      </div>
                      <div className={s.best}>
                        <Trophy size={18} />
                        {row.highest ? `最高 Lv.${row.highest}` : '未勝利'}
                      </div>
                      <span>
                        {row.games}戦 {row.wins}勝
                      </span>
                      <strong>{row.games ? `${Math.round((100 * row.wins) / row.games)}%` : '—'}</strong>
                      <button
                        type="button"
                        disabled={!ids.length}
                        aria-label={`${name}の苦手な札を練習`}
                        onClick={() => start({ mode: 'practice', color: name, ids })}
                      >
                        苦手 {ids.length}枚 <ChevronRight size={17} />
                      </button>
                    </div>
                  )
                })}
              </div>
              <button type="button" className="primary" onClick={() => setPage('battle')}>
                対戦する <ArrowRight />
              </button>
            </>
          )}
        </main>
      ) : (
        <main className={s.hero}>
          <div className={s.art} />
          <section className={s.setup} aria-label={battle ? '対戦設定' : '練習設定'}>
            <h1>
              五色<em>百人一首</em>
              <span>{battle ? '対戦' : '練習'}</span>
            </h1>
            {colorPicker}
            {battle ? (
              <Rival level={level} manual={manual[color] !== undefined} change={(n) => setLevel(color, n)} />
            ) : (
              <fieldset>
                <legend>練習する札</legend>
                <div className={s.levels}>
                  <button
                    type="button"
                    aria-pressed={selectedGroup === 'all'}
                    onClick={() => setGroup('all')}
                  >
                    全20枚
                  </button>
                  <button
                    type="button"
                    aria-pressed={selectedGroup === 'quick'}
                    onClick={() => setGroup('quick')}
                  >
                    3枚だけ
                  </button>
                  <button
                    type="button"
                    aria-label="苦手な札"
                    aria-pressed={selectedGroup === 'weak'}
                    disabled={!weak.length}
                    onClick={() => setGroup('weak')}
                  >
                    苦手な札（{weak.length}枚）
                  </button>
                </div>
              </fieldset>
            )}
            {!battle && selectedGroup === 'all' && (
              <div className={s.direction}>
                <button type="button" aria-pressed={!reverse} onClick={() => setReverse(false)}>
                  上の句から
                </button>
                <button type="button" aria-pressed={reverse} onClick={() => setReverse(true)}>
                  下の句から
                </button>
                <button type="button" onClick={() => setRanking(true)}>
                  <Trophy size={18} />
                  ランキング
                </button>
              </div>
            )}
            <StartButton battle={battle} begin={begin} />
            <Missions plan={plan} study={study} battle={() => start({ color, mode: 'battle' })} />
          </section>
        </main>
      )}
      {ranking && (
        <Modal title="ランキング" close={() => setRanking(false)}>
          <Ranking color={color} reverse={reverse} rankingId={rankingId} />
        </Modal>
      )}
      {share && (
        <Modal title="共有" close={() => setShare(false)}>
          <div className={s.shareContent}>
            <p>スマホのカメラで読み取って、かるた日和を開こう！</p>
            <img src="/share.png" alt="かるた日和のQRコード" />
            <a href="https://goshiki-hyakunin-isshu.pages.dev/">goshiki-hyakunin-isshu.pages.dev</a>
          </div>
        </Modal>
      )}
      {help && (
        <Modal title="遊び方" close={() => setHelp(false)}>
          <h3>うたちゃんと対戦</h3>
          <p>
            「おまかせ」では、色ごとの勝敗や練習をもとに次の試合の強さが決まります。試合中は変わりません。＋と−やスライダーでレベルを1〜100に固定できます。
          </p>
          <h3>札を覚える</h3>
          <p>
            選んだ色の20枚を並べます。手前があなたの陣地です。暗記の1分間は、札を押すと決まり字と上の句を確認できます。
          </p>
          <h3>相手より早く取ろう</h3>
          <p>
            読み上げを聞いて、下の句の札をタップ。相手の陣地の札も取れます。17首で枚数の多い方が勝ちです。同点なら、次の1枚で勝負を決めます。
          </p>
          <h3>お手つきに注意</h3>
          <p>
            1首につき触れるのは1回。まちがえたら取った札を1枚場に出し、次に取った人が1枚もらえます。持ち札がなければ次の1回はお休みです。
          </p>
          <h3>練習する</h3>
          <p>
            全20枚では、上の句から下の句を、または下の句から上の句を探します。まちがえても正しい札を取るまで続けます。20枚を取るまでのタイムは、色と出題方向ごとにこの端末に残ります。
          </p>
          <p>
            決まり字は、どの歌か分かる最初の数音です。練習では、決まり字をヒントにして下の句を覚えましょう。取り逃した札や練習でまちがえた札は「苦手な札」に並びます。対戦で取るか、練習でヒントなしで正解すると復習の印が消えます。
          </p>
          <h3>百首図鑑とミッション</h3>
          <p>
            覚えた札の星を集めましょう。今日のミッションは色ごとに3つ、日本時間の午前0時に新しくなります。「3枚だけ」で今日の課題や苦手な札を練習できます。
          </p>
          <h3>記録を引き継ぐ</h3>
          <p>
            ゲストの記録はこの端末に残ります。画面上の「おうちの設定」から保護者がログインすると、ほかの端末でも続きから遊べます。ゲストの記録を移すには、自分のプロフィールを選び、もう一度設定を開いてください。
          </p>
          <a href="/about.html" target="_blank" rel="noreferrer">
            音声・素材とプライバシー
          </a>
        </Modal>
      )}
    </div>
  )
}
