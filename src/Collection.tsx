import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, Circle, Crown, Flower, Star, BookOpen, CircleCheck, Swords } from 'lucide-react'
import { colors, type Color, type Poem } from './game'
import type { Entry } from './records'
import { book, daily, jstDayStart, reviewIds } from './progress'
import s from './Collection.module.css'

type Study = (ids: number[]) => void

export function useDaily(cards: Poem[], history: Entry[]) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const next = jstDayStart(now) + 24 * 60 * 60 * 1000
    const refresh = () => setNow(Date.now())
    const timer = window.setTimeout(refresh, next - Date.now())
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [now])
  return useMemo(() => daily(cards, history, now), [cards, history, now])
}

export function Missions({
  plan,
  study,
  battle,
}: {
  plan: ReturnType<typeof daily>
  study?: Study
  battle?: () => void
}) {
  const practice = plan.tasks.some((t) => !t.done && t.practice)
  const count = plan.tasks.filter((task) => task.done).length
  return (
    <details className={s.missions}>
      <summary>
        <Flower size={21} />
        <span>今日のミッション</span>
        <b>{count === 3 ? 'ぜんぶ達成！' : `${count} / 3`}</b>
        <ChevronDown size={18} />
      </summary>
      <ul>
        {plan.tasks.map(({ label, done }) => (
          <li key={label} data-done={done}>
            {done ? (
              <CircleCheck size={20} role="img" aria-label="達成" />
            ) : (
              <Circle size={20} role="img" aria-label="挑戦中" />
            )}
            {label}
          </li>
        ))}
      </ul>
      {battle && count < 3 && !practice && (
        <button type="button" onClick={battle}>
          <Swords size={18} />
          この色で対戦
        </button>
      )}
      {study && practice && (
        <button type="button" onClick={() => study(plan.quick)}>
          <BookOpen size={18} />
          3枚だけ練習
        </button>
      )}
    </details>
  )
}

type Props = {
  openScroll?: () => void
  poems: Poem[]
  color: Color
  choose: (color: Color) => void
  study: Study
  history: Entry[]
}
export function Collection({ openScroll, poems, color, choose, study, history }: Props) {
  const all = useMemo(() => book(poems, history), [poems, history])
  const learned = all.filter((mark) => mark.stars >= 2)
  const marks = all.filter((mark) => mark.card.color === color)
  const review = reviewIds(marks)
  return (
    <main className={s.book}>
      <div className={s.heading}>
        <h1>わたしの百首図鑑</h1>
        <div>
          <span>
            覚えた札 <b>{learned.length}</b> / 100枚
          </span>
          <progress max="100" value={learned.length} aria-label={`覚えた札 ${learned.length}枚 / 100枚`} />
        </div>
      </div>
      <div className={s.sets}>
        {colors.map((name, i) => {
          const count = learned.filter((mark) => mark.card.color === name).length
          return (
            <button
              key={name}
              type="button"
              aria-label={`${name} ${count}枚 / 20枚`}
              aria-pressed={color === name}
              onClick={() => choose(name)}
            >
              <span className={s.art} style={{ backgroundPositionX: `${25 * i}%` }}>
                {color === name && <Check size={18} />}
              </span>
              <span>{name}</span>
              <span>{count} / 20</span>
              <progress aria-hidden="true" max="20" value={count} />
            </button>
          )
        })}
      </div>
      {openScroll && (
        <button type="button" className="secondary" onClick={openScroll}>
          <BookOpen size={20} />
          絵巻物をひらく
        </button>
      )}
      <details className={s.key}>
        <summary>
          <Star size={18} fill="#ecba51" />
          星と王冠の集め方 <ChevronDown size={18} />
        </summary>
        <p>星が2つ以上の札を「覚えた札」に数えるよ。星や王冠はずっと残るよ。</p>
        <p>星1つ　練習で正解するか、対戦で取る</p>
        <p>星2つ　練習でヒントなしで2回続けて正解</p>
        <p>星3つ　対戦で上の句のうちに取る</p>
        <p>王冠　対戦で同じ札を3回続けて、決まり字から1.5秒以内に上の句で取る</p>
      </details>
      <div className={s.lead}>
        <h2>{color}の札</h2>
        {review.length > 0 && (
          <button type="button" onClick={() => study(review)}>
            <BookOpen size={18} />
            復習の札を練習（{review.length}枚）
          </button>
        )}
      </div>
      <p>札を押すと、その1枚を練習できるよ。</p>
      {review.length > 0 && (
        <p>
          取り逃した札や練習でまちがえた札に「復習」がつくよ。対戦で取るか、練習でヒントなしで正解すると消えるよ。
        </p>
      )}
      <div className={s.pages}>
        {marks.map(({ card, stars, crown, review }) => (
          <button
            key={card.id}
            type="button"
            aria-label={`「${card.key}」を練習`}
            aria-describedby={`status-${card.id} upper-${card.id} lower-${card.id}`}
            onClick={() => study([card.id])}
          >
            <span hidden id={`status-${card.id}`}>
              {review && '復習 '}
              {crown ? '王冠' : `星${stars}つ`}
            </span>
            <span className={s.rank}>
              <b>{card.key}</b>
              {review && <span className={s.review}>復習</span>}
              <span role="img" aria-label={crown ? '王冠' : `星${stars}つ`}>
                {crown ? (
                  <Crown size={24} fill="#ecba51" />
                ) : (
                  [1, 2, 3].map((n) => (
                    <Star
                      size={18}
                      key={n}
                      fill={stars >= n ? '#ecba51' : 'none'}
                      color={stars >= n ? '#a16d14' : '#b7ab95'}
                    />
                  ))
                )}
              </span>
            </span>
            <span id={`upper-${card.id}`}>{card.upper}</span>
            <span id={`lower-${card.id}`}>{card.lower}</span>
          </button>
        ))}
      </div>
    </main>
  )
}
