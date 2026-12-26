import { useState, useMemo } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  Crown,
  Ear,
  Hand,
  History,
  MapPinned,
  Rabbit,
  ScrollText,
  UsersRound,
  Lock,
  Check,
  Star,
} from 'lucide-react'
import { colors, type Color } from './game'
import type { Entry } from './records'
import type { Selection } from './Lobby'
import { jstDayStart, type Mark } from './progress'
import { rivals, route, teacher, visited, type Adventure } from './outings'
import { Scene } from './Scene'
import art from './data/scroll.json'
import s from './Play.module.css'

const activities = {
  listen: ['一音でも早く', 'わかったら音を止めて、札を取ろう。', Ear],
  teach: ['うたちゃんの先生', '覚えた歌を教えてあげよう。', Rabbit],
  flick: ['決まり字！いまだ！', '指をためて、聞き分けて、札へ！', Hand],
  echo: ['前の自分と対戦', 'あの日の自分と、同じ17首で勝負。', History],
  pair: ['かぞくで協力かるた', 'ふたりで力を合わせて17枚。', UsersRound],
  scroll: ['百首の絵巻物', '星がふえると、絵が動き出すよ。', ScrollText],
  trip: ['日本全国の旅', 'ご当地の歌で勝負して、旅の印を集めよう。', MapPinned],
} as const
type Topic = keyof typeof activities
type Props = {
  marks: Mark[]
  history: Entry[]
  color: Color
  choose: (c: Color) => void
  start: (r: Selection) => void
  initial?: Topic
}
function Stars({ mark }: { mark: Mark }) {
  return (
    <span role="img" className={s.stars} aria-label={mark.crown ? '王冠' : `星${mark.stars}つ`}>
      {mark.crown ? (
        <Crown size={18} />
      ) : (
        [1, 2, 3].map((i) => <Star key={i} size={18} fill={i <= mark.stars ? 'currentColor' : 'none'} />)
      )}
    </span>
  )
}

function focusTitle(title: HTMLHeadingElement | null) {
  if (!title) return
  title.focus({ preventScroll: true })
  if (window.scrollY > 0) window.scrollTo(0, 0)
}

export function PlayMenu({ marks, history, color, choose, start, initial }: Props) {
  const [topic, setTopic] = useState<Topic | undefined>(initial)
  const [index, setIndex] = useState<number>()

  const list = marks.filter((m) => m.card.color === color)
  const selected = index === undefined ? null : list[index]
  const today = jstDayStart(Date.now())
  const { learned, review } = useMemo(() => teacher(history, today), [history, today])
  const stamps = useMemo(() => visited(history), [history])
  const best = useMemo(() => {
    let score: number | undefined
    for (const game of history)
      if ('rounds' in game && game.special === 'pair' && game.color === color)
        score = Math.max(score ?? 0, game.player)
    return score
  }, [history, color])
  const go = (adventure: Adventure, c = color) => start({ mode: 'play', color: c, adventure })
  const opponents = topic === 'echo' ? rivals(history, color, today) : []
  const stats = {
    teach: `${learned.size} / 100枚`,
    scroll: `${marks.filter((m) => m.stars > 0).length} / 100首`,
    trip: `${stamps.size} / ${route.length}か所`,
    pair: best !== undefined ? `家族のベスト ${best}枚` : '',
  }
  return (
    <main className={s.wrap}>
      {topic && (
        <button
          type="button"
          className={s.back}
          onClick={() => {
            setTopic(undefined)
            setIndex(undefined)
          }}
        >
          <ArrowLeft size={18} />
          あそび一覧
        </button>
      )}
      <h1 key={`${topic}-${index}`} ref={focusTitle} tabIndex={-1}>
        {topic ? activities[topic][0] : '今日は何してあそぶ？'}
      </h1>
      {topic !== 'trip' && (
        <fieldset className={s.colors} aria-label="あそぶ札の色">
          {colors.map((name, i) => (
            <button
              key={name}
              type="button"
              onClick={() => {
                setIndex(undefined)
                choose(name)
              }}
              aria-pressed={color === name}
            >
              <i style={{ backgroundPositionX: `${i * 25}%` }} />
              {name}
            </button>
          ))}
        </fieldset>
      )}
      {!topic && (
        <div className={s.grid}>
          {(Object.keys(activities) as Topic[]).map((key) => {
            const [label, copy, Icon] = activities[key]
            return (
              <button
                key={key}
                type="button"
                aria-label={label}
                className={s.tile}
                onClick={() => setTopic(key)}
              >
                <span className={s.icon}>
                  <Icon size={26} />
                </span>
                <span>
                  <b>{label}</b>
                  <span>{copy}</span>
                  {(key === 'teach' || key === 'scroll' || key === 'trip' || key === 'pair') &&
                    stats[key] && <strong>{stats[key]}</strong>}
                </span>
                <ChevronRight size={19} />
              </button>
            )
          })}
        </div>
      )}
      {topic === 'echo' && (
        <>
          <p>同じ順に読み上げるよ。前の自分が取れなかった札はチャンス！ 17首で同点なら引き分けだよ。</p>
          <div className={s.grid}>
            {opponents.map(({ label, game }) => (
              <button
                key={label}
                type="button"
                disabled={!game}
                className={s.tile}
                onClick={game ? () => go({ kind: 'echo', game, label }) : undefined}
              >
                <History />
                <span>
                  <b>{label}の自分</b>
                  {game
                    ? `${new Date(game.at).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' })} ・ ${game.player}枚`
                    : 'この日の対戦記録なし'}
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
          {!opponents.some((opponent) => opponent.game) && (
            <button className="primary" type="button" onClick={() => start({ mode: 'battle', color })}>
              まずは対戦する
            </button>
          )}
        </>
      )}
      {(topic === 'listen' || topic === 'flick' || topic === 'pair') && (
        <section className={s.intro}>
          <img src="/usagi.webp" alt="" width="88" height="88" />
          {topic === 'listen' ? (
            <p>
              3首の歌を聞こう。わかったら「ストップ」で止めて、下の句を選ぼう。わからなければ続きも聞けるよ。前と同じ札で、何音早くなったかな？
            </p>
          ) : topic === 'flick' ? (
            <>
              <p>
                同じ音から始まる札を聞き分ける3問。「ここを押す」に指を置いて、決まり字が聞こえたら正しい札まで指をすべらせてね。
              </p>
              <p>押してから札をタップしても、キーボードで選んでもいいよ。</p>
            </>
          ) : (
            <>
              <p>
                ひとりは歌を聞いて、下の句のはじめを声で教えよう。もうひとりは札を開いて探してね。交代しながら17枚集めよう！
              </p>
              <p>ヒントなしで一度で取れた枚数がふたりの記録だよ。</p>
              {best !== undefined && <b>{stats.pair} / 17枚</b>}
            </>
          )}
          <button type="button" className="primary" onClick={() => go({ kind: topic })}>
            はじめる
          </button>
        </section>
      )}
      {topic === 'teach' && (
        <>
          <div className={s.note}>
            <img src="/usagi.webp" alt="うたちゃん" width="60" height="60" />
            <div>
              <b>教えた札　{stats.teach}</b>
              <p>
                {review.some((id) => list.some((m) => m.card.id === id))
                  ? '昨日までに教わった札を、もう一度いっしょにやろう！'
                  : '教えたい歌を選んでね。教わった歌はわたしも取るよ！'}
              </p>
            </div>
          </div>
          <div className={s.cards}>
            {list.map((m) => (
              <button
                key={m.card.id}
                type="button"
                aria-label={`${m.card.key}を教える`}
                onClick={() => go({ kind: 'teach', id: m.card.id })}
              >
                <b>{m.card.key}</b>
                <span>{m.card.lower.split(' ')[0]}</span>
                <strong>
                  {review.includes(m.card.id)
                    ? '復習しよう'
                    : learned.has(m.card.id)
                      ? '教えたよ'
                      : m.stars >= 2
                        ? '得意な札'
                        : '教える'}
                </strong>
              </button>
            ))}
          </div>
        </>
      )}
      {topic === 'scroll' &&
        (selected && index !== undefined ? (
          <article className={s.detail}>
            <b>
              {color}の絵巻　{index + 1} / {list.length}首
            </b>
            <button type="button" onClick={() => setIndex(undefined)}>
              絵巻一覧
            </button>
            <Scene id={selected.card.id} stars={selected.stars} />
            <Stars mark={selected} />
            <h2>
              {selected.card.upper}
              <br />
              {selected.card.lower}
            </h2>
            {selected.crown ? (
              <p>
                <b>{art[selected.card.id - 1][1]}</b>　{art[selected.card.id - 1][2]}
              </p>
            ) : (
              <p>
                {
                  [
                    'まだ星がないよ。まずはこの札を練習しよう。',
                    'ヒントなしで2回続けて正解すると絵に色がつくよ。',
                    '対戦で上の句のうちに取ると絵が動き出すよ。',
                    '対戦で3回続けて決まり字から1.5秒以内に上の句で取ると、作者と歌のお話が読めるよ。',
                  ][selected.stars]
                }
              </p>
            )}
            <div className={s.steps}>
              <button type="button" disabled={index === 0} onClick={() => setIndex(index - 1)}>
                前の歌
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => start({ mode: 'practice', color, ids: [selected.card.id] })}
              >
                この札を練習
              </button>
              <button type="button" disabled={index === list.length - 1} onClick={() => setIndex(index + 1)}>
                次の歌
              </button>
            </div>
          </article>
        ) : (
          <>
            <p>星ひとつで線が、ふたつで色が、みっつで動きが加わるよ。王冠で作者のお話も読めるよ。</p>
            <div className={s.cards}>
              {list.map((m, i) => (
                <button
                  type="button"
                  key={m.card.id}
                  aria-label={`${m.card.key}の絵巻`}
                  onClick={() => setIndex(i)}
                >
                  <Scene id={m.card.id} stars={m.stars} />
                  <b>{m.card.key}</b>
                  <Stars mark={m} />
                </button>
              ))}
            </div>
          </>
        ))}
      {topic === 'trip' && (
        <>
          <p>各地の札でうたちゃんと勝負！ 勝つか、図鑑でその歌の星を2つ集めると次の場所に行けるよ。</p>
          <h2>旅の思い出　{stats.trip}</h2>
          <div className={s.grid}>
            {route.map(({ place, kana, pref, id, note }, i) => {
              const m = marks[id - 1],
                prev = route[i - 1]
              const open = !i || stamps.has(id) || stamps.has(prev.id) || marks[prev.id - 1].stars >= 2
              return (
                <button
                  type="button"
                  key={id}
                  className={s.place}
                  disabled={!open}
                  aria-label={`${place}へ${stamps.has(id) ? ' もう一度' : ''}`}
                  onClick={() => go({ kind: 'trip', id }, m.card.color)}
                >
                  <Scene id={id} stars={stamps.has(id) ? 3 : open ? 2 : 1} />
                  <span>
                    <b>
                      {i + 1}. {place}（{kana}）{open && 'へ行く'}
                    </b>
                  </span>
                  <span>
                    {pref}・{m.card.color}の札
                  </span>
                  <span>{stamps.has(id) ? note : open ? m.card.upper : `${prev.place}の次に開くよ`}</span>
                  {stamps.has(id) ? (
                    <strong>
                      <Check size={18} />
                      旅の印
                    </strong>
                  ) : (
                    !open && <Lock />
                  )}
                </button>
              )
            })}
          </div>
        </>
      )}
    </main>
  )
}
