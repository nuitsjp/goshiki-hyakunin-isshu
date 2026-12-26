import { useEffect, useRef, useState, type ReactNode } from 'react'
import { formatTime, Ranking, saveTime } from './Ranking'
import { ArrowLeft, ChevronRight, Lightbulb, Volume2 } from 'lucide-react'
import { BoardCard, useCardSelection, usePlayback, type Session } from './Arena'
import { TrackError, useTrack } from './Track'
import { Modal, SoundButton } from './Lobby'
import { shuffle, type Poem } from './game'
import type { Answer } from './records'
import s from './Study.module.css'

function choices(target: Poem, cards: Poem[]) {
  const others = shuffle(cards.filter((p) => p.id !== target.id)).slice(0, 3)
  return shuffle([target, ...others])
}

type PracticeProps = Session & {
  rankingId?: string
  reverse?: boolean
  ids?: number[]
  onAnswer: (answer: Answer) => void
  onComplete?: () => void
  battle: () => void
  children?: ReactNode
}

export function Practice({
  rankingId,
  reverse = false,
  cards,
  ids,
  reader,
  toggle,
  muted,
  exit,
  onAnswer,
  onComplete,
  battle,
  children,
}: PracticeProps) {
  const [queue, setQueue] = useState(() => shuffle(ids ? cards.filter((p) => ids.includes(p.id)) : cards))
  const [index, setIndex] = useState(0)
  const [misses, setMisses] = useState<Poem[]>([])
  const target = queue[index]
  const [board, setBoard] = useState(() => (ids ? undefined : shuffle(cards)))
  const [total, setTotal] = useState(0)
  const [saveFailed, setSaveFailed] = useState(false)
  const full = !ids
  const pressed = useRef(false)
  const course = { color: cards[0].color, reverse, rankingId }

  function restart() {
    setQueue(shuffle(!full && misses.length ? misses : queue))
    if (full) setBoard(shuffle(cards))
    setTotal(0)
    setSaveFailed(false)
    setIndex(0)
    setMisses([])
  }

  return (
    <main className={s.study}>
      <header>
        <button type="button" aria-label="練習をやめる" onClick={exit}>
          <ArrowLeft size={20} />
          戻る
        </button>
        <strong>
          {cards[0].color}の札 ・ {full ? (reverse ? '下の句から' : '上の句から') : '練習'}
        </strong>
        <SoundButton muted={muted} toggle={toggle} />
      </header>
      {target ? (
        <Question
          key={full ? 'board' : index}
          target={target}
          cards={cards}
          board={board}
          remaining={queue.slice(index)}
          reverse={reverse}
          total={total}
          reader={reader}
          exit={exit}
          following={queue[index + 1]?.id}
          index={index}
          count={queue.length}
          onAnswer={onAnswer}
          next={(correct, ms) => {
            if (!correct) setMisses([...misses, target])
            setTotal(total + ms)
            if (full && index + 1 === queue.length) {
              try {
                saveTime(course, total + ms)
              } catch {
                setSaveFailed(true)
              }
            }
            if (index + 1 === queue.length) onComplete?.()
            setIndex(index + 1)
          }}
        />
      ) : (
        <section
          className={s.end}
          onPointerDownCapture={() => {
            pressed.current = true
          }}
          onClickCapture={(event) => {
            // 最後の札を離した場所に現れたボタンへの合成クリックを無視する。
            if (event.detail && !pressed.current) event.stopPropagation()
            pressed.current = false
          }}
        >
          <img src="/usagi.webp" alt="" width="76" height="76" />
          <h1>練習おつかれさま！</h1>
          {full && <h2>タイム {formatTime(total)}</h2>}
          <p>{full ? '一度で取れた札' : '正解した札'}</p>
          <strong>
            {queue.length - misses.length} / {queue.length}
          </strong>
          {saveFailed && <p role="alert">タイムを保存できませんでした。</p>}
          {full && <Ranking {...course} />}
          {children}
          <button type="button" className={full || misses.length ? 'secondary' : 'primary'} onClick={battle}>
            この色で対戦
          </button>
          <button type="button" className={full || misses.length ? 'primary' : 'secondary'} onClick={restart}>
            {!full && misses.length ? 'まちがえた札を練習' : 'もう一度練習'}
          </button>
          <button type="button" onClick={exit}>
            ホームに戻る
          </button>
        </section>
      )}
    </main>
  )
}

type QuestionProps = Pick<Session, 'reader' | 'cards' | 'exit'> & {
  board?: Poem[]
  remaining: Poem[]
  total: number
  reverse: boolean
  following?: number
  target: Poem
  index: number
  count: number
  next: (correct: boolean, ms: number) => void
  onAnswer: (answer: Answer) => void
}

function Clock({ elapsed }: { elapsed: () => number }) {
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 100)
    return () => clearInterval(timer)
  }, [])
  return <time role="timer">{formatTime(elapsed())}</time>
}

function Question({
  target,
  cards,
  reader,
  index,
  count,
  next,
  following,
  exit,
  onAnswer,
  board,
  remaining,
  total,
  reverse,
}: QuestionProps) {
  const [options] = useState(() => board ?? choices(target, cards))
  const [hint, setHint] = useState(false)
  const [hintUsed, setHintUsed] = useState(false)
  const [selection, setSelection] = useState<number>()
  const elapsedBeforeReplay = useRef(0)
  const answered = useRef(false)
  const correct = selection === target.id
  const select = useCardSelection(choose)

  const { ready, failed, retry } = useTrack(reader, target.id, following)
  const offset = reverse ? target.timing.lower : 0
  const { paused, resume } = usePlayback(reader, ready, offset)
  const elapsed = () => elapsedBeforeReplay.current + Math.max(0, reader.elapsed - offset)

  if (failed) return <TrackError retry={retry} exit={exit} />
  if (!ready && !board)
    return (
      <p className="message" role="status">
        読み上げを準備しています…
      </p>
    )

  function choose(id: number) {
    if (answered.current || paused || !ready) return
    const isCorrect = id === target.id
    answered.current = !board || isCorrect
    const ms = Math.round(elapsed())
    // 星と対戦レベルの判定には、上の句から選んだ最初の回答だけを使う。
    if (selection === undefined && !reverse)
      onAnswer({
        color: target.color,
        id: target.id,
        correct: isCorrect,
        ms,
        hint: hintUsed,
        at: Date.now(),
      })
    reader.cue(isCorrect ? 'player' : 'fault')
    if (board && isCorrect) {
      // 残りの取り札を同じ位置に残し、次の歌の回答状態だけを初期化する。
      setSelection(undefined)
      setHint(false)
      setHintUsed(false)
      elapsedBeforeReplay.current = 0
      answered.current = false
      next(selection === undefined, ms)
    } else setSelection(id)
  }

  function replay() {
    elapsedBeforeReplay.current = elapsed()
    reader.play(offset)
  }

  const instruction = reverse ? '上の句を取ろう' : '下の句を取ろう'
  const clue = reverse ? target.key : target.upper
  return (
    <section className={board ? s.round : s.question}>
      {board ? (
        <div className={s.prompt}>
          <div>
            {ready && (
              <span>
                {index + 1} / {count} 首目
              </span>
            )}
            {ready && <Clock elapsed={() => total + elapsed()} />}
          </div>
          <h1>{ready ? (reverse ? target.lower : target.key) : '読み上げを準備中…'}</h1>
          <p role="status">
            {hint ? clue : selection !== undefined ? 'おしい！もう一度選ぼう' : instruction}
          </p>
        </div>
      ) : (
        <>
          <p>
            {index + 1} / {count} 首目
          </p>
          <h1>{target.key}</h1>
          <p>{hint || selection !== undefined ? target.upper : '決まり字に合う札を選ぼう'}</p>
        </>
      )}
      <fieldset className={board ? s.field : s.options} disabled={!ready} aria-label="取り札">
        {options.map((card) => {
          if (board && !remaining.includes(card)) return <span key={card.id} />
          let status: string | undefined
          if (!board && selection !== undefined && card === target) status = 'player'
          if (!correct && card.id === selection) status = 'wrong'
          return (
            <BoardCard
              key={card.id}
              card={card}
              upper={reverse}
              select={select}
              disabled={paused || (!board && selection !== undefined)}
              status={status}
            />
          )
        })}
      </fieldset>
      {!board && selection !== undefined ? (
        <>
          <div className={s.feedback} role="status">
            <b>{correct ? '正解！' : 'おしい！'}</b> {target.lower}
          </div>
          <button type="button" className="primary" onClick={() => next(correct, 0)}>
            {index + 1 === count ? '結果を見る' : '次の歌へ'} <ChevronRight />
          </button>
        </>
      ) : (
        <div className={s.actions}>
          <button type="button" className="secondary" disabled={!ready} onClick={replay}>
            <Volume2 />
            もう一度聞く
          </button>
          <button
            type="button"
            className="secondary"
            aria-pressed={hint}
            disabled={!ready}
            onClick={() => {
              setHint((visible) => !visible)
              setHintUsed(true)
            }}
          >
            <Lightbulb />
            ヒント
          </button>
        </div>
      )}
      {paused && (
        <Modal title="一時停止" close={resume}>
          <button type="button" className="primary" onClick={resume}>
            再開する
          </button>
          <button type="button" className="secondary" onClick={exit}>
            ホームに戻る
          </button>
        </Modal>
      )}
    </section>
  )
}
