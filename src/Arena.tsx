import { memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { Hand, Pause, Play, SkipForward, Timer } from 'lucide-react'
import {
  advance,
  createGame,
  decide,
  finishAt,
  prefix,
  regulation,
  timeoutAt,
  type Game,
  type Poem,
} from './game'
import { Modal, SoundButton } from './Lobby'
import type { Reader } from './sound'
import { TrackError, useTrack } from './Track'
import type { Result } from './records'
import s from './Arena.module.css'

export type Session = {
  reader: Pick<Reader, keyof Reader>
  muted: boolean
  toggle: () => void
  exit: () => void
  cards: Poem[]
}

type Match = Session & {
  activating?: boolean
  order?: Poem[]
  replay?: Result['rounds']
  level: number
  done: (result: Result) => void
}

export function usePlayback(reader: Session['reader'], ready: boolean, offset = 0) {
  const [paused, setPaused] = useState(() => document.hidden)
  const started = useRef(false)

  useEffect(() => {
    function onHidden() {
      if (document.hidden) setPaused(true)
    }
    document.addEventListener('visibilitychange', onHidden)
    onHidden()
    return () => document.removeEventListener('visibilitychange', onHidden)
  }, [])

  useLayoutEffect(() => {
    if (paused) reader.pause()
  }, [reader, paused])

  // 中断中に届いた歌だけ再開時に開始し、途中の歌は再生位置を保つ。
  useLayoutEffect(() => {
    if (!ready || paused || started.current) return
    if (offset) reader.play(offset)
    else reader.play()
    started.current = true
  }, [reader, ready, paused, offset])
  useLayoutEffect(() => {
    if (!ready) return
    return () => {
      if (started.current) reader.stop()
      started.current = false
    }
  }, [reader, ready])

  function resume() {
    reader.resume()
    setPaused(false)
  }
  return { paused, pause: () => setPaused(true), resume }
}

export function Fuda({
  card,
  select,
  status,
  disabled,
  reverse = false,
  upper = false,
}: {
  card: Poem
  select: (id: number) => void
  status?: string
  disabled: boolean
  reverse?: boolean
  upper?: boolean
}) {
  const label = upper ? card.upper : card.lower
  const text = label.replaceAll(' ', '')
  return (
    <button
      type="button"
      className={s.card}
      aria-label={label}
      data-upper={upper || undefined}
      data-long={text.length > 15 || undefined}
      data-color={card.color}
      data-state={status}
      disabled={disabled}
      onPointerDown={(event) => {
        if (!disabled && event.button === 0 && event.isPrimary) select(card.id)
      }}
      onKeyDown={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.preventDefault()
        if (!disabled && !event.repeat) select(card.id)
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

type BoardProps = {
  game: Game
  select: (id: number) => void
  peek?: Poem
  settled: boolean
  disabled: boolean
}

export const BoardCard = memo(Fuda)

// 札には同じ関数を渡し、判定には直近の盤面を使う。
export function useCardSelection(select: ((id: number) => void) | undefined) {
  const handler = useRef(select)
  useLayoutEffect(() => {
    handler.current = select
  }, [select])
  return useCallback((id: number) => handler.current?.(id), [])
}

const Board = memo(function Board({ game, select, peek, settled, disabled }: BoardProps) {
  const choose = useCardSelection(disabled || settled ? undefined : select)
  return (
    <fieldset className={s.board} aria-label="取り札" disabled={settled}>
      {game.board.map((card, i) => {
        if (!game.remaining.includes(card)) return <span key={card.id} className={s.empty} />
        let status: string | undefined
        if (peek === card) status = 'peek'
        if (game.wrong.player === card.id || game.wrong.cpu === card.id) status = 'wrong'
        if (settled && game.remaining[0] === card) status = game.taken ?? 'answer'
        return (
          <BoardCard
            key={card.id}
            card={card}
            select={choose}
            reverse={i < 10}
            status={status}
            disabled={disabled}
          />
        )
      })}
    </fieldset>
  )
})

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

export function Arena({ cards, activating, order, replay, level, reader, muted, toggle, done, exit }: Match) {
  const [game, setGame] = useState(() => createGame(cards, level, Math.random, replay, order))
  const [seconds, setSeconds] = useState(60)
  const memoryLeft = useRef(60_000)
  const [peek, setPeek] = useState<Poem>()
  const [line, setLine] = useState('…')
  const [timeout, setTimeoutFlag] = useState(false)
  const memorizing = seconds > 0
  const target = game.remaining[0]
  const decider = game.rounds.length === regulation
  const settled = !!game.taken || timeout

  const { ready: loaded, failed, retry } = useTrack(reader, target.id, game.remaining[1]?.id)
  const ready = loaded && !activating
  const { paused, pause, resume } = usePlayback(reader, !memorizing && ready)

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
        ...(updated.decider ? { decider: updated.decider } : {}),
      })
    } else {
      setGame(updated)
      setLine('…')
      setTimeoutFlag(false)
    }
  }

  const judge = useCallback(
    (ms: number, id?: number) => {
      const state = decide(game, ms, id)
      if (state !== game) {
        reader.cue(state.taken ?? 'fault')
        setGame(state)
      }
      return state
    },
    [game, reader],
  )
  const select = useCallback(
    (id: number) => {
      if (memorizing) setPeek(game.board.find((p) => p.id === id))
      else if (ready) judge(reader.elapsed, id)
    },
    [memorizing, game.board, ready, judge, reader],
  )

  const tick = useEffectEvent(() => {
    const elapsed = reader.elapsed
    const state = judge(elapsed)
    if (elapsed >= finishAt(state)) {
      next(state)
      return
    }
    if (state.taken || timeout) return
    if (elapsed >= timeoutAt(state)) setTimeoutFlag(true)
    else setLine(subtitle(target, elapsed))
  })

  const advanceSettled = useEffectEvent(() => next(game))

  useEffect(() => {
    if (paused || failed) return
    if (!memorizing) {
      if (!ready) return
      if (settled) {
        // 獲得後と時間切れ後は入力も字幕も変わらない。中断や音声時計の遅れも考慮する。
        const end = finishAt(game)
        let timer = window.setTimeout(waitForEnd, Math.max(40, end - reader.elapsed))
        function waitForEnd() {
          const left = end - reader.elapsed
          if (left <= 0) advanceSettled()
          else timer = window.setTimeout(waitForEnd, Math.max(10, left))
        }
        return () => window.clearTimeout(timer)
      }
      const timer = window.setInterval(tick, 40)
      return () => window.clearInterval(timer)
    }
    const end = performance.now() + memoryLeft.current
    const timer = window.setInterval(
      () => setSeconds(Math.max(1, Math.ceil((end - performance.now()) / 1000))),
      200,
    )
    const alarm = window.setTimeout(() => {
      window.clearInterval(timer)
      setSeconds(0)
    }, memoryLeft.current)
    return () => {
      memoryLeft.current = end - performance.now()
      window.clearInterval(timer)
      window.clearTimeout(alarm)
    }
  }, [paused, memorizing, ready, failed, settled, game, reader])

  if (failed) return <TrackError retry={retry} exit={exit} />
  const disabled = paused || (!memorizing && (!ready || game.skip.player || !!game.wrong.player))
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
        <Board
          game={game}
          select={select}
          peek={memorizing ? peek : undefined}
          settled={settled}
          disabled={disabled}
        />
        <aside className={s.side}>
          <div className={s.scores}>
            <div>
              あなた<b>{game.player}</b>
            </div>
            <span>場 {game.pot}枚</span>
            <div>
              <span className={s.rivalName}>
                {replay ? (
                  '前の自分'
                ) : (
                  <>
                    <img src="/usagi.webp" alt="うたちゃん" width="26" height="26" />
                    Lv.{level}
                  </>
                )}
              </span>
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
              <button type="button" className="primary" onClick={() => setSeconds(0)}>
                <Play size={19} />
                暗記を終える
              </button>
            </div>
          ) : (
            <div className={s.reader}>
              <strong role="status" className={s.status} data-taken={game.taken}>
                {ready ? feedback(game, timeout) : '読み上げを準備しています…'}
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
      : game.rounds.length === regulation - 1 && (game.replay || game.player !== game.cpu)
  return last ? '結果を見る' : '次の歌へ'
}
