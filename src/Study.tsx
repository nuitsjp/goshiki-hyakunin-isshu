import { useLayoutEffect, useState } from 'react'
import { ArrowLeft, ChevronRight, Lightbulb, Repeat2, Trophy, Volume2 } from 'lucide-react'
import { Fuda, type Session } from './Arena'
import { TrackError, useTrack } from './Track'
import { SoundButton } from './Lobby'
import { levels, shuffle, type Poem } from './game'
import type { Result } from './records'
import s from './Study.module.css'

function choices(target: Poem, cards: Poem[]) {
  const others = shuffle(cards.filter((p) => p.id !== target.id)).slice(0, 3)
  return shuffle([target, ...others])
}

export function Practice({ cards, ids, reader, toggle, muted, exit }: Session & { ids?: number[] }) {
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
          next={(correct) => {
            if (!correct) setMisses([...misses, target])
            setIndex(index + 1)
          }}
        />
      ) : (
        <section className={s.end}>
          <img src="/fan.svg" alt="" width="72" />
          <h1>練習おつかれさま！</h1>
          <p>正解した札</p>
          <strong>
            {queue.length - misses.length} / {queue.length}
          </strong>
          <button type="button" className="primary" onClick={restart}>
            {misses.length ? 'まちがえた札を練習' : 'もう一度練習'}
          </button>
          <button type="button" className="secondary" onClick={exit}>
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
}

function Question({ target, cards, reader, index, count, next, following, exit }: QuestionProps) {
  const [options] = useState(() => choices(target, cards))
  const [hint, setHint] = useState(false)
  const [selection, setSelection] = useState<number>()
  const correct = selection === target.id

  const { ready, failed, retry } = useTrack(reader, target.id, following)
  useLayoutEffect(() => {
    if (!ready) return
    reader.play()
    return () => reader.stop()
  }, [reader, ready])

  if (failed) return <TrackError retry={retry} exit={exit} />
  if (!ready)
    return (
      <p className="message" role="status">
        読み上げを準備しています…
      </p>
    )

  function choose(id: number) {
    setSelection(id)
    reader.cue(id === target.id ? 'player' : 'fault')
  }

  return (
    <section className={s.question}>
      <p>
        {index + 1} / {count} 首目
      </p>
      <h1>{target.key}</h1>
      <p>{hint || selection ? target.upper : '決まり字に合う札を選ぼう'}</p>
      <div className={s.options}>
        {options.map((card) => {
          let status: string | undefined
          if (selection && card === target) status = 'player'
          if (!correct && card.id === selection) status = 'wrong'
          return <Fuda key={card.id} card={card} select={choose} disabled={!!selection} status={status} />
        })}
      </div>
      {selection ? (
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
          <button type="button" className="secondary" onClick={() => reader.play()}>
            <Volume2 />
            もう一度聞く
          </button>
          <button type="button" className="secondary" aria-pressed={hint} onClick={() => setHint(!hint)}>
            <Lightbulb />
            ヒント
          </button>
        </div>
      )}
    </section>
  )
}

type ResultsProps = {
  result: Result
  cards: Poem[]
  repeat: () => void
  home: () => void
  study: (ids: number[]) => void
}

export function Results({ result, cards, repeat, home, study }: ResultsProps) {
  const { color, level, won, rounds, player, cpu } = result
  const lost = rounds.filter((r) => !r.taken).map((r) => r.id)
  const wins = rounds.filter((r) => r.taken)
  const average = wins.reduce((sum, r) => sum + (r.ms ?? 0), 0) / wins.length
  const early = wins.filter((r) =>
    cards.some((c) => c.id === r.id && r.ms !== null && r.ms < c.timing.lower),
  ).length
  return (
    <main className={s.results}>
      <p>
        {color}の札　対　Lv.{level} {levels[level - 1].name}
      </p>
      <h1>
        {won && <Trophy />} {won ? 'あなたの勝ち！' : '相手の勝ち'}
      </h1>
      {player === cpu && <p>同点決定戦で決着</p>}
      <div className={s.score}>
        <span>あなた</span>
        <b>{player}</b>対<b>{cpu}</b>
        <span>相手</span>
      </div>
      <div className={s.metrics}>
        <div>
          平均の取り時間<b>{wins.length ? `${(average / 1000).toFixed(2)}秒` : '—'}</b>
        </div>
        <div>
          上の句で獲得<b>{early}枚</b>
        </div>
        <div>
          お手つき<b>{rounds.filter((r) => r.fault).length}回</b>
        </div>
      </div>
      <div className={s.actions}>
        <button type="button" className="primary" onClick={repeat}>
          <Repeat2 />
          もう一度対戦
        </button>
        {lost.length > 0 && (
          <button type="button" className="secondary" onClick={() => study(lost)}>
            取れなかった札を練習
          </button>
        )}
      </div>
      <button type="button" onClick={home}>
        <ArrowLeft size={19} />
        ホームに戻る
      </button>
      {lost.length > 0 && (
        <section className={s.review}>
          <h2>取れなかった札</h2>
          {cards
            .filter((card) => lost.includes(card.id))
            .map((card) => (
              <div key={card.id}>
                <b>{card.key}</b>
                <span>{card.upper}</span>
                <span>{card.lower}</span>
              </div>
            ))}
        </section>
      )}
    </main>
  )
}
