import { useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ChevronRight, Lightbulb, Volume2 } from 'lucide-react'
import { Fuda, usePlayback, type Session } from './Arena'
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
  ids?: number[]
  onAnswer: (answer: Answer) => void
  onComplete?: () => void
  battle: () => void
  children?: ReactNode
}

export function Practice({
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

  function restart() {
    setQueue(shuffle(misses.length ? misses : queue))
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
        <strong>{cards[0].color}の札 ・ 練習</strong>
        <SoundButton muted={muted} toggle={toggle} />
      </header>
      {target ? (
        <Question
          key={index}
          target={target}
          cards={cards}
          reader={reader}
          exit={exit}
          following={queue[index + 1]?.id}
          index={index}
          count={queue.length}
          onAnswer={onAnswer}
          next={(correct) => {
            if (!correct) setMisses([...misses, target])
            if (index + 1 === queue.length) onComplete?.()
            setIndex(index + 1)
          }}
        />
      ) : (
        <section className={s.end}>
          <img src="/usagi.webp" alt="" width="76" height="76" />
          <h1>練習おつかれさま！</h1>
          <p>正解した札</p>
          <strong>
            {queue.length - misses.length} / {queue.length}
          </strong>
          {children}
          <button type="button" className={misses.length ? 'secondary' : 'primary'} onClick={battle}>
            この色で対戦
          </button>
          <button type="button" className={misses.length ? 'primary' : 'secondary'} onClick={restart}>
            {misses.length ? 'まちがえた札を練習' : 'もう一度練習'}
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
  following?: number
  target: Poem
  index: number
  count: number
  next: (correct: boolean) => void
  onAnswer: (answer: Answer) => void
}

function Question({ target, cards, reader, index, count, next, following, exit, onAnswer }: QuestionProps) {
  const [options] = useState(() => choices(target, cards))
  const [hint, setHint] = useState(false)
  const [hintUsed, setHintUsed] = useState(false)
  const [selection, setSelection] = useState<number>()
  const elapsedBeforeReplay = useRef(0)
  const answered = useRef(false)
  const correct = selection === target.id

  const { ready, failed, retry } = useTrack(reader, target.id, following)
  const { paused, resume } = usePlayback(reader, ready)

  if (failed) return <TrackError retry={retry} exit={exit} />
  if (!ready)
    return (
      <p className="message" role="status">
        読み上げを準備しています…
      </p>
    )

  function choose(id: number) {
    if (answered.current) return
    answered.current = true
    const isCorrect = id === target.id
    onAnswer({
      color: target.color,
      id: target.id,
      correct: isCorrect,
      ms: Math.round(elapsedBeforeReplay.current + reader.elapsed),
      hint: hintUsed,
      at: Date.now(),
    })
    setSelection(id)
    reader.cue(isCorrect ? 'player' : 'fault')
  }

  function replay() {
    elapsedBeforeReplay.current += reader.elapsed
    reader.play()
  }

  return (
    <section className={s.question}>
      <p>
        {index + 1} / {count} 首目
      </p>
      <h1>{target.key}</h1>
      <p>{hint || selection !== undefined ? target.upper : '決まり字に合う札を選ぼう'}</p>
      <div className={s.options}>
        {options.map((card) => {
          let status: string | undefined
          if (selection !== undefined && card === target) status = 'player'
          if (!correct && card.id === selection) status = 'wrong'
          return (
            <Fuda
              key={card.id}
              card={card}
              select={choose}
              disabled={paused || selection !== undefined}
              status={status}
            />
          )
        })}
      </div>
      {selection !== undefined ? (
        <>
          <div className={s.feedback} role="status">
            <b>{correct ? '正解！' : 'おしい！'}</b> {target.lower}
          </div>
          <button type="button" className="primary" onClick={() => next(correct)}>
            {index + 1 === count ? '結果を見る' : '次の歌へ'} <ChevronRight />
          </button>
        </>
      ) : (
        <div className={s.actions}>
          <button type="button" className="secondary" onClick={replay}>
            <Volume2 />
            もう一度聞く
          </button>
          <button
            type="button"
            className="secondary"
            aria-pressed={hint}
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
