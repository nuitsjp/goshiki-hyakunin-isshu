import { ArrowLeft, Repeat2, Trophy, Sparkles, BookOpen } from 'lucide-react'
import type { Poem } from './game'
import { battles, type Result, type Entry } from './records'
import { book, highlights, reviewIds, stats } from './progress'
import { Missions, useDaily } from './Collection'
import s from './Study.module.css'

type ResultsProps = {
  result: Result
  cards: Poem[]
  history: Entry[]
  nextLevel: number
  repeat: () => void
  home: () => void
  study: (ids: number[]) => void
}

export function Results({ result, cards, history, nextLevel, repeat, home, study }: ResultsProps) {
  const { color, level, won, rounds, player, cpu } = result
  const current = [result, ...history]
  const marks = book(cards, current)
  const played = result.decider ? [...rounds, result.decider] : rounds
  const lost = reviewIds(marks).filter((id) => played.some((r) => r.id === id && !r.taken && !r.skipped))
  const { early, average, faults } = stats(cards, result)
  const previous = battles(history).find((match) => match.color === color)
  const last = previous && stats(cards, previous)
  const notes = highlights(cards, result, history)
  const feature = notes.find((note) => note.card) ?? {
    title: '次はこの札をねらおう！',
    card: cards.find((card) => card.id === lost[0]),
  }
  const learned = marks.filter((mark) => mark.stars >= 2).length
  const plan = useDaily(cards, current)
  const close = !won && cpu - player === 1
  return (
    <main className={s.results}>
      <p>
        {color}の札　対　うたちゃん Lv.{level}
      </p>
      <h1>
        {won && <Trophy />} {won ? 'あなたの勝ち！' : close ? 'おしい！ あと1枚！' : '相手の勝ち'}
      </h1>
      {player === cpu && <p>同点決定戦で決着</p>}
      <div className={s.score}>
        <span>あなた</span>
        <b>{player}</b>対<b>{cpu}</b>
        <span>うたちゃん</span>
      </div>
      <section className={s.growth}>
        <img src="/usagi.webp" width="86" height="86" alt="" />
        <div>
          <h2>
            <Sparkles size={20} />
            今日の成長
          </h2>
          {feature.card && (
            <>
              <b>{feature.title}</b>
              <p>{feature.card.upper}</p>
              <p>{feature.card.lower}</p>
            </>
          )}
          {notes
            .filter((n) => !n.card)
            .map((note) => (
              <b key={note.title}>{note.title}</b>
            ))}
          <p>
            {color}の札を覚えた数　{learned} / 20枚
          </p>
        </div>
      </section>
      <div className={s.metrics}>
        <div>
          平均の取り時間<b>{average !== null ? `${(average / 1000).toFixed(2)}秒` : '—'}</b>
          {last && last.average !== null && <span>前回 {(last.average / 1000).toFixed(2)}秒</span>}
        </div>
        <div>
          上の句で獲得<b>{early}枚</b>
          {last && <span>前回 {last.early}枚</span>}
        </div>
        <div>
          お手つき<b>{faults}回</b>
          {last && <span>前回 {last.faults}回</span>}
        </div>
      </div>
      <p className={s.next}>
        {result.automatic
          ? `${nextLevel > level ? 'うたちゃんもレベルアップ！ ' : 'おまかせで '}次は Lv.${nextLevel}`
          : `手動で Lv.${level} に固定中`}
      </p>
      <div className={s.actions}>
        <button type="button" className="primary" onClick={repeat}>
          <Repeat2 />
          もう一度対戦
        </button>
        {lost.length > 3 && (
          <button type="button" className="secondary" onClick={() => study(lost.slice(0, 3))}>
            <BookOpen size={20} />
            3枚だけ復習
          </button>
        )}
      </div>
      <button type="button" onClick={home}>
        <ArrowLeft size={19} />
        ホームに戻る
      </button>
      <Missions plan={plan} study={study} battle={repeat} />
      {lost.length > 0 && (
        <section className={s.review}>
          <h2>取れなかった札</h2>
          <button type="button" className="secondary" onClick={() => study(lost)}>
            取れなかった札を練習
          </button>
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
