import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Star,
} from 'lucide-react'
import { type Color, colors, levels } from './game'
import { type Result, summarize } from './records'
import s from './Lobby.module.css'

export type Selection = { mode: 'battle' | 'practice'; level: number; color: Color; ids?: number[] }
type Settings = { muted: boolean; toggle: () => void }
type Props = Settings & { initial: Selection; results: Result[]; start: (choice: Selection) => void }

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
  { id: 'stats', label: '成績', icon: Trophy },
] as const

export function Lobby({ initial, results, start, muted, toggle }: Props) {
  const [page, setPage] = useState<(typeof tabs)[number]['id']>(initial.mode)
  const [color, setColor] = useState(initial.color)
  const [level, setLevel] = useState(initial.level)
  const [weakOnly, setWeakOnly] = useState(false)
  const [help, setHelp] = useState(false)
  const weak = summarize(results, color).weak
  const battle = page === 'battle'
  return (
    <div className={s.lobby}>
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
              onClick={() => setPage(id)}
            >
              <Icon size={20} />
              {label}
            </button>
          ))}
        </nav>
        <div className={s.tools}>
          <button type="button" className={s.help} aria-label="遊び方" onClick={() => setHelp(true)}>
            <CircleHelp size={21} />
            <span>遊び方</span>
          </button>
          <SoundButton muted={muted} toggle={toggle} />
        </div>
      </header>
      {page === 'stats' ? (
        <main className={s.stats}>
          <h1>対戦成績</h1>
          <p>勝った相手に星がつきます。成績はこのブラウザーに保存されます。</p>
          <div className={s.table}>
            {colors.map((name, i) => {
              const row = summarize(results, name)
              return (
                <div key={name} className={s.row}>
                  <div className={s.set}>
                    <span className={s.print} style={{ backgroundPositionX: `${i * 25}%` }} />
                    {name}
                  </div>
                  <div className={s.stars}>
                    {levels.map(({ name }, j) => {
                      const won = row.cleared.includes(j + 1)
                      return (
                        <Star
                          key={name}
                          aria-label={name + (won ? 'に勝利' : 'は未勝利')}
                          role="img"
                          color={won ? '#b57915' : '#d5cbb4'}
                          fill={won ? '#edb636' : 'none'}
                        />
                      )
                    })}
                  </div>
                  <span>
                    {row.games}戦 {row.wins}勝
                  </span>
                  <strong>{row.games ? `${Math.round((100 * row.wins) / row.games)}%` : '—'}</strong>
                  <button
                    type="button"
                    disabled={!row.weak.length}
                    aria-label={`${name}の苦手な札を練習`}
                    onClick={() => start({ mode: 'practice', color: name, level, ids: row.weak })}
                  >
                    苦手 {row.weak.length}枚 <ChevronRight size={17} />
                  </button>
                </div>
              )
            })}
          </div>
          <button type="button" className="primary" onClick={() => setPage('battle')}>
            対戦する <ArrowRight />
          </button>
        </main>
      ) : (
        <main className={s.hero}>
          <div className={s.art} />
          <section className={s.setup} aria-label={battle ? '対戦設定' : '練習設定'}>
            <h1>
              五色<em>百人一首</em>
              <span>{battle ? '対戦' : '練習'}</span>
            </h1>
            <fieldset>
              <legend>札の色</legend>
              <div className={s.colors}>
                {colors.map((name, i) => (
                  <button
                    type="button"
                    key={name}
                    aria-pressed={color === name}
                    onClick={() => {
                      setColor(name)
                      setWeakOnly(false)
                    }}
                  >
                    <span className={s.print} style={{ backgroundPositionX: `${i * 25}%` }}>
                      {color === name && <Check size={22} strokeWidth={3} />}
                    </span>
                    {name}
                  </button>
                ))}
              </div>
            </fieldset>
            {battle ? (
              <fieldset>
                <legend>相手の強さ</legend>
                <div className={s.levels}>
                  {levels.map(({ name }, i) => (
                    <button
                      type="button"
                      aria-pressed={level === i + 1}
                      key={name}
                      onClick={() => setLevel(i + 1)}
                    >
                      <small aria-hidden="true">Lv.{i + 1}</small>
                      {name}
                    </button>
                  ))}
                </div>
              </fieldset>
            ) : (
              <fieldset>
                <legend>練習する札</legend>
                <div className={s.levels}>
                  <button type="button" aria-pressed={!weakOnly} onClick={() => setWeakOnly(false)}>
                    全20枚
                  </button>
                  <button
                    type="button"
                    aria-label="苦手な札"
                    aria-pressed={weakOnly}
                    disabled={!weak.length}
                    onClick={() => setWeakOnly(true)}
                  >
                    苦手な札（{weak.length}枚）
                  </button>
                </div>
              </fieldset>
            )}
            <button
              type="button"
              className="primary"
              onClick={() =>
                start({ color, level, mode: page, ...(!battle && weakOnly ? { ids: weak } : {}) })
              }
            >
              {battle ? '対戦' : '練習'}をはじめる
              <ArrowRight />
            </button>
            <p className={s.note}>
              {battle ? 'コンピューターと対戦 ・ 1試合 約3分' : '上の句を聞いて、4枚から下の句を選ぼう'}
            </p>
          </section>
        </main>
      )}
      {help && (
        <Modal title="遊び方" close={() => setHelp(false)}>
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
            決まり字は、どの歌か分かる最初の数音です。練習では、決まり字をヒントにして下の句を覚えましょう。対戦で取り負けた回数が多い札が「苦手な札」に並びます。
          </p>
          <a href="/about.html" target="_blank" rel="noreferrer">
            音声・素材とプライバシー
          </a>
        </Modal>
      )}
    </div>
  )
}
