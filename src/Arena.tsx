import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Hand, Pause, Play, SkipForward, Timer } from 'lucide-react'
import { advance, createGame, decide, levels, prefix, regulation, type Game, type Poem } from './game'
import { Modal, SoundButton } from './Lobby'
import type { Reader } from './sound'
import type { Result } from './records'
import s from './Arena.module.css'

export type Session = {
  reader: Pick<Reader, keyof Reader>
  muted: boolean
  toggle: () => void
  exit: () => void
  cards: Poem[]
}

type Match = Session & { level: number; done: (result: Result) => void }

export function Fuda({
  card,
  select,
  status,
  disabled,
  reverse = false,
}: {
  card: Poem
  select: (id: number) => void
  status?: string
  disabled: boolean
  reverse?: boolean
}) {
  const text = card.lower.replaceAll(' ', '')
  return (
    <button
      type="button"
      className={s.card}
      aria-label={card.lower}
      data-long={text.length > 15 || undefined}
      data-color={card.color}
      data-state={status}
      disabled={disabled}
      onPointerDown={(event) => {
        if (event.button === 0 && event.isPrimary) select(card.id)
      }}
      onClick={(event) => {
        if (event.detail === 0) select(card.id)
      }}
    >
      <span className={reverse ? s.reverse : undefined}>
        <span className={s.kana}>{text}</span>
      </span>
      {status === 'cpu' && <Hand className={s.hand} aria-hidden="true" />}
    </button>
  )
}

function subtitle(card: Poem, elapsed: number) {
  const { ends, lower } = card.timing
  if (elapsed >= lower) return card.lower
  const count = ends.filter((t) => t <= elapsed).length
  return (
    card.upper
      .replaceAll(' ', '')
      .match(/.[ゃゅょ]?/gu)
      ?.slice(0, count)
      .join('') || '…'
  )
}

function feedback(game: Game, finished: boolean) {
  if (game.taken === 'player') return 'あなたが取りました'
  if (game.taken === 'cpu') return '相手が取りました'
  if (finished) return '時間切れ'
  if (game.wrong.player) return game.rest.player ? 'お手つき！ 次は1回休み' : 'お手つき！'
  if (game.wrong.cpu) return '相手のお手つき'
  if (game.skip.player) return 'あなたは1回休み'
  if (game.skip.cpu) return '相手は1回休み'
  return '読み上げ中'
}

export function Arena({ cards, level, reader, muted, toggle, done, exit }: Match) {
  const [game, setGame] = useState(() => createGame(cards, level))
  const [paused, setPaused] = useState(false)
  const [seconds, setSeconds] = useState(60)
  const memoryLeft = useRef(60_000)
  const [peek, setPeek] = useState<Poem>()
  const [line, setLine] = useState('…')
  const [timeout, setTimeoutFlag] = useState(false)
  const memorizing = seconds > 0
  const target = game.remaining[0]
  const decider = game.rounds.length === regulation
  const settled = !!game.taken || timeout

  function read(card: Poem) {
    setSeconds(0)
    setLine('…')
    setTimeoutFlag(false)
    reader.play(card.id)
  }

  function pause() {
    reader.pause()
    setPaused(true)
  }
  function resume() {
    reader.resume()
    setPaused(false)
  }

  function next(current: Game) {
    const updated = advance(current)
    if (updated.winner) {
      done({
        color: target.color,
        level,
        player: updated.player,
        cpu: updated.cpu,
        won: updated.winner === 'player',
        rounds: updated.rounds,
      })
    } else {
      setGame(updated)
      read(updated.remaining[0])
    }
  }

  function judge(ms: number, id?: number) {
    const state = decide(game, ms, id)
    if (state !== game) {
      reader.cue(state.taken ?? 'fault')
      setGame(state)
    }
    return state
  }
  function select(id: number) {
    if (memorizing) setPeek(game.board.find((p) => p.id === id))
    else judge(reader.elapsed, id)
  }

  const tick = useEffectEvent(() => {
    const elapsed = reader.elapsed
    const state = judge(elapsed)
    const over = elapsed >= target.timing.duration
    if (elapsed >= target.timing.duration + (state.taken ? 450 : 1400)) {
      next(state)
      return
    }
    if (over) setTimeoutFlag(true)
    setLine(subtitle(target, elapsed))
  })

  const start = useEffectEvent(() => read(target))
  useEffect(() => {
    if (paused) return
    if (!memorizing) {
      const timer = window.setInterval(tick, 40)
      return () => window.clearInterval(timer)
    }
    const end = performance.now() + memoryLeft.current
    const alarm = window.setTimeout(start, memoryLeft.current)
    const timer = window.setInterval(
      () => setSeconds(Math.max(1, Math.ceil((end - performance.now()) / 1000))),
      200,
    )
    return () => {
      memoryLeft.current = end - performance.now()
      window.clearInterval(timer)
      window.clearTimeout(alarm)
    }
  }, [paused, memorizing])

  const onHidden = useEffectEvent(() => {
    if (document.hidden) pause()
  })
  useEffect(() => {
    document.addEventListener('visibilitychange', onHidden)
    return () => document.removeEventListener('visibilitychange', onHidden)
  }, [])

  return (
    <main className={s.arena}>
      <div className={s.frame}>
        <header className={s.top}>
          <span className={s.name}>
            <img src="/fan.svg" alt="" width="36" />
            {target.color}の札
          </span>
          <strong>
            {memorizing ? '暗記時間' : decider ? '同点決定戦' : `${game.rounds.length + 1} / 17 首目`}
          </strong>
          <div>
            <SoundButton muted={muted} toggle={toggle} />
            <button type="button" className="icon" aria-label="一時停止" onClick={pause}>
              <Pause />
            </button>
          </div>
        </header>
        <section className={s.board} aria-label="取り札">
          {game.board.map((card, i) => {
            if (!game.remaining.includes(card)) return <span key={card.id} className={s.empty} />
            let status: string | undefined
            if (memorizing && peek === card) status = 'peek'
            if (game.wrong.player === card.id || game.wrong.cpu === card.id) status = 'wrong'
            if (settled && target === card) status = game.taken ?? 'answer'
            return (
              <Fuda
                key={card.id}
                card={card}
                select={select}
                reverse={i < 10}
                status={status}
                disabled={!memorizing && (settled || game.skip.player || !!game.wrong.player)}
              />
            )
          })}
        </section>
        <aside className={s.side}>
          <div className={s.scores}>
            <div>
              あなた<b>{game.player}</b>
            </div>
            <span>場 {game.pot}枚</span>
            <div>
              Lv.{level} {levels[level - 1].name}
              <b>{game.cpu}</b>
            </div>
          </div>
          {memorizing ? (
            <div className={s.reader}>
              <div className={s.clock}>
                <Timer />
                {seconds}秒
              </div>
              <div className={s.words}>
                {peek ? (
                  <>
                    <strong>{peek.key}</strong>
                    <span>{peek.upper}</span>
                  </>
                ) : (
                  <>
                    <strong>札の場所を覚えよう</strong>
                    <span>札を押すと決まり字が見られます</span>
                  </>
                )}
              </div>
              <button type="button" className="primary" onClick={() => read(target)}>
                <Play size={19} />
                暗記を終える
              </button>
            </div>
          ) : (
            <div className={s.reader}>
              <strong role="status" className={s.status} data-taken={game.taken}>
                {feedback(game, timeout)}
              </strong>
              <div className={s.words}>
                <strong>{settled ? `決まり字　${prefix(game.remaining)}` : line}</strong>
                {settled && <span>{target.lower}</span>}
              </div>
              {settled && (
                <button type="button" className="secondary" onClick={() => next(game)}>
                  {advanceLabel(game)} <SkipForward size={18} />
                </button>
              )}
            </div>
          )}
        </aside>
      </div>
      {paused && (
        <Modal title="一時停止" close={resume}>
          <button type="button" className="primary" onClick={resume}>
            再開する
          </button>
          <button type="button" className="secondary" onClick={exit}>
            対戦をやめる
          </button>
        </Modal>
      )}
    </main>
  )
}

function advanceLabel(game: Game) {
  const last =
    game.rounds.length === regulation
      ? game.taken
      : game.rounds.length === regulation - 1 && game.player !== game.cpu
  return last ? '結果を見る' : '次の歌へ'
}
