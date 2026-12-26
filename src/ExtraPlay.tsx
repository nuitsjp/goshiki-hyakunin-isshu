import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { ArrowLeft, Pause, Volume2 } from 'lucide-react'
import { Arena, Fuda, usePlayback, type Session } from './Arena'
import { Modal, SoundButton } from './Lobby'
import { useTrack, TrackError } from './Track'
import { regulation, shuffle, type Poem, type Round } from './game'
import { bestTime, stoppedAt, teacher, route, targetGroup, newWins, type Adventure } from './outings'
import type { Entry, Result, Answer } from './records'
import { Scene } from './Scene'
import s from './ExtraPlay.module.css'

type Props = Session & {
  adventure: Adventure
  history: Entry[]
  record: (entry: Entry) => Promise<void>
  complete: () => void
  level: number
}
type Solo = Exclude<Adventure, { kind: 'echo' }>
const names = {
  listen: '一音でも早く',
  teach: 'うたちゃんの先生',
  flick: '決まり字！いまだ！',
  trip: '日本全国の旅',
  pair: 'かぞくで協力かるた',
}

export function ExtraPlay(props: Props) {
  const { adventure, cards, record, exit, level } = props
  const [result, setResult] = useState<Result>()
  if (adventure.kind === 'echo') {
    const before = adventure.game.rounds
    if (!result)
      return (
        <Arena
          {...props}
          replay={before}
          level={level}
          done={(match) => {
            const saved: Result = { ...match, at: Date.now(), special: 'echo' }
            void record(saved)
            setResult(saved)
          }}
        />
      )
    return (
      <main className={s.summary}>
        <h1>
          {result.won ? 'あなたの勝ち！' : result.player === result.cpu ? '引き分け！' : '前の自分の勝ち'}
        </h1>
        <p>
          いまの自分　{result.player} 対 {result.cpu}　{adventure.label}の自分
        </p>
        <strong>新しく上の句で取れた札　{newWins(cards, result.rounds, before)}枚</strong>
        <button type="button" className="primary" onClick={() => setResult(undefined)}>
          もう一度対戦
        </button>
        <button type="button" className="secondary" onClick={exit}>
          戻る
        </button>
      </main>
    )
  }
  return <Lessons {...props} adventure={adventure} />
}
type LessonsProps = Props & { adventure: Solo }
function Lessons(props: LessonsProps) {
  const { cards, adventure, muted, toggle, record, exit, complete, history } = props
  const { kind } = adventure
  const [queue] = useState(() => {
    if ('id' in adventure) return cards.filter((p) => p.id === adventure.id)
    if (kind === 'flick') return targetGroup(cards).slice(0, 3)
    return shuffle(cards).slice(0, kind === 'pair' ? regulation : 3)
  })
  const [rounds, setRounds] = useState<Round[]>([])
  const [turn, setTurn] = useState(0)
  const current = rounds.length
  const target = queue[current]
  const total = rounds.filter((r) => r.taken).length
  const retry = () => {
    setTurn((n) => n + 1)
    setRounds([])
  }
  function next(round: Round) {
    const played = [...rounds, round]
    if (played.length === queue.length) {
      if (kind === 'pair') {
        const player = played.filter((r) => r.taken).length
        void record({
          special: 'pair',
          rounds: played,
          level: 1,
          color: cards[0].color,
          at: Date.now(),
          won: player === regulation,
          player,
          cpu: 0,
        })
      }
      complete()
    }
    setRounds(played)
  }
  let best = total
  if (!target && kind === 'pair') {
    for (const entry of history)
      if ('rounds' in entry && entry.special === 'pair' && entry.color === cards[0].color)
        best = Math.max(best, entry.player)
  }
  return (
    <main className={s.field}>
      <header>
        <button type="button" onClick={exit}>
          <ArrowLeft size={18} />
          戻る
        </button>
        <b>{kind === 'pair' ? '協力かるた' : names[kind]}</b>
        <SoundButton muted={muted} toggle={toggle} />
      </header>
      {target ? (
        <Question
          key={`${turn}-${current}`}
          {...props}
          next={next}
          retryRound={retry}
          target={target}
          following={queue[current + 1]?.id}
          index={current}
          count={queue.length}
        />
      ) : (
        <div className={s.summary}>
          <img src="/usagi.webp" alt="" width="92" height="92" />
          <h1>{kind === 'pair' ? 'ふたりで17枚集めたよ！' : 'おつかれさま！'}</h1>
          <strong>
            {kind === 'pair' ? '一度で取れた札' : '自力で取れた札'}　{total}枚 / {queue.length}枚
          </strong>
          {kind === 'pair' && <p>家族のベスト　{best}枚</p>}
          <button type="button" className="primary" onClick={retry}>
            もう一度
          </button>
          <button type="button" className="secondary" onClick={exit}>
            あそびにもどる
          </button>
        </div>
      )}
    </main>
  )
}

type QuestionProps = LessonsProps & {
  target: Poem
  following?: number
  index: number
  count: number
  next: (round: Round) => void
  retryRound: () => void
}
function Question({
  target,
  following,
  index,
  count,
  adventure,
  cards,
  reader,
  history,
  exit,
  next,
  record,
  retryRound,
  level,
}: QuestionProps) {
  const { kind } = adventure
  const listen = kind === 'listen',
    flick = kind === 'flick',
    pair = kind === 'pair',
    teach = kind === 'teach',
    trip = kind === 'trip'
  const [choices] = useState(() => {
    const rest = cards.filter((p) => p.id !== target.id)
    const pool = flick ? rest.filter((p) => p.key[0] === target.key[0]) : rest
    return shuffle([target, ...shuffle(pool).slice(0, 3)])
  })
  const [opened, setOpened] = useState(!pair)
  const [armed, setArmed] = useState(!flick)
  const [hint, setHint] = useState(false)
  const [miss, setMiss] = useState(false)
  const [frozen, setFrozen] = useState<number>()
  const [answer, setAnswer] = useState<Answer>()
  const [selected, setSelected] = useState<number>()
  const [demo, setDemo] = useState<'reading' | 'taken'>()
  const [tooSoon, setTooSoon] = useState(false)
  const [ms, setMs] = useState(0)
  const settled = useRef(false)
  const [prior] = useState(() => (listen ? bestTime(history, target.id) : undefined))
  const [taught] = useState(() => teach && teacher(history, Date.now()).learned.has(target.id))
  const { ready, failed, retry } = useTrack(reader, target.id, following)
  const { paused, pause, resume } = usePlayback(reader, ready && armed)
  const threshold = target.timing.ends[target.key.length - 1]
  const place = trip && route.find((p) => p.id === target.id)
  const deadline = target.timing.lower + Math.round(5000 - level * 30)
  const sounds = Array.from(target.upper.replaceAll(' ', '').matchAll(/.[ゃゅょ]?/gu), (m) => m[0])
  const line = sounds.slice(0, target.timing.ends.filter((t) => t <= ms).length).join('')
  const stopped = frozen !== undefined
  const early = flick && answer && answer.ms < threshold
  const disabled = !!demo || paused || !!answer || !armed || (listen && !stopped)
  const restart = () => {
    if (stopped && frozen < target.timing.duration) reader.play(frozen)
    else reader.play()
    setMs(stopped && frozen < target.timing.duration ? frozen : 0)
    setFrozen(undefined)
  }

  function choose(id: number) {
    if (settled.current || demo || paused || !armed) return
    const elapsed = Math.max(0, Math.round(frozen ?? reader.elapsed))
    const correct = id === target.id && (!flick || elapsed >= threshold) && (!trip || elapsed < deadline)
    if (!correct && (pair || listen)) {
      setMiss(true)
      reader.cue('fault')
      if (listen) restart()
      return
    }
    settled.current = true
    const outcome = {
      color: target.color,
      id: target.id,
      correct,
      hint: hint || miss,
      ms: elapsed,
      at: Date.now(),
    }
    setAnswer(outcome)
    setSelected(id)
    if (!pair) void record({ ...outcome, play: kind })
    reader.cue(correct ? 'player' : 'fault')
    if (teach || listen) reader.play()
  }

  const tick = useEffectEvent(() => {
    const now = reader.elapsed
    setMs(Math.min(now, target.timing.duration))
    if (trip && now >= deadline) choose(0)
    if (demo === 'reading' && now >= threshold + 580) {
      setDemo('taken')
      reader.cue('cpu')
    }
  })
  useEffect(() => {
    if (!ready || !armed || paused || stopped || answer || demo === 'taken') return
    if ((teach && !demo) || (pair && hint)) return
    const timer = window.setInterval(tick, 40)
    return () => window.clearInterval(timer)
  }, [ready, armed, paused, stopped, answer, demo, teach, pair, hint])
  if (failed) return <TrackError retry={retry} exit={exit} />
  if (!ready) return <p role="status">読み上げを準備しています…</p>

  const own = answer?.correct && !answer.hint
  const result = answer?.correct
    ? '正解！'
    : early
      ? 'まだ早かったね'
      : trip && !selected
        ? 'うたちゃんが取ったよ'
        : 'おしい！'
  const stamp = place && answer?.correct
  const handleNext = () =>
    next({ id: target.id, taken: !!own, fault: !own, ms: own && answer ? answer.ms : null })
  return (
    <section className={s.question}>
      <div className={s.info}>
        <span>
          {place ? `${place.place}で勝負` : pair ? `あと${count - index}枚` : `${index + 1} / ${count} 首目`}
        </span>
        <button type="button" onClick={pause} aria-label="一時停止">
          <Pause size={19} />
          一時停止
        </button>
      </div>
      {teach && (
        <div className={s.speech}>
          <img src="/usagi.webp" alt="うたちゃん" width="58" height="58" />
          <b>
            {demo === 'taken' && !answer
              ? 'ひとりで取れたよ！'
              : demo
                ? '覚えたよ！ わたしが取るね！'
                : taught
                  ? '先生、もう一度いっしょに！'
                  : '先生、つづきの札をえらんで！'}
          </b>
        </div>
      )}
      <h1 aria-live="off">{answer || (hint && !listen) || teach ? target.upper : line || '…'}</h1>
      {trip && !answer && (
        <progress aria-label="うたちゃんが取るまで" value={Math.max(0, deadline - ms)} max={deadline} />
      )}
      {pair && !opened && <p>下の句のはじめを相手に教えてね。</p>}
      {hint && !answer && <p>「{target.lower[0]}」から始まるよ</p>}
      {listen && !answer && (
        <button
          type="button"
          className={stopped ? 'secondary' : 'primary'}
          onClick={() => {
            if (stopped) {
              restart()
              return
            }
            const time = Math.max(0, Math.round(reader.elapsed))
            setTooSoon(time < threshold)
            if (time < threshold) return
            reader.stop()
            setMs(time)
            setFrozen(time)
          }}
        >
          {stopped ? '続きから聞く' : 'ストップ'}
        </button>
      )}
      {tooSoon && <p role="status">もう少し聞いてから止めよう。</p>}
      {miss && !answer && <p role="status">おしい！ もう一度さがそう。</p>}
      {opened ? (
        <div className={s.cards} style={{ gridTemplateColumns: `repeat(${choices.length},minmax(0,1fr))` }}>
          {choices.map((card) => (
            <Fuda
              key={card.id}
              card={card}
              disabled={disabled}
              select={choose}
              status={
                card === target && demo === 'taken'
                  ? 'cpu'
                  : answer
                    ? card === target
                      ? trip && !answer.correct
                        ? 'cpu'
                        : 'player'
                      : card.id === selected
                        ? 'wrong'
                        : undefined
                    : undefined
              }
            />
          ))}
        </div>
      ) : (
        <button className="primary" type="button" onClick={() => setOpened(true)}>
          札をひらく
        </button>
      )}
      {flick && !answer && (
        <button
          type="button"
          className={s.hold}
          aria-label={armed ? 'ためているよ' : 'ここを押す'}
          onClick={() => setArmed(true)}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return
            e.currentTarget.setPointerCapture(e.pointerId)
            setArmed(true)
          }}
          onPointerUp={(e) => {
            if (!e.isPrimary || !e.currentTarget.hasPointerCapture(e.pointerId)) return
            const node = document.elementFromPoint(e.clientX, e.clientY)?.closest('button[data-color]')
            const match = choices.find((c) => c.lower === node?.getAttribute('aria-label'))
            if (match) choose(match.id)
          }}
          data-armed={armed}
        >
          {armed ? '聞き分けて札へ！' : 'ここを押す'}
        </button>
      )}
      {!answer && demo === 'taken' && (
        <button type="button" className="primary" onClick={exit}>
          先生にもどる
        </button>
      )}
      {teach && taught && !answer && !demo && (
        <button
          type="button"
          className="primary"
          onClick={() => {
            setDemo('reading')
            reader.play()
          }}
        >
          うたちゃんにまかせる
        </button>
      )}
      {!answer && !demo && (
        <div className={s.actions}>
          {(teach || pair) && (
            <button type="button" className="secondary" onClick={() => setHint(true)}>
              ヒント
            </button>
          )}
          {(teach || pair || listen) && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setFrozen(undefined)
                setMs(0)
                reader.play()
                setHint(true)
              }}
            >
              <Volume2 size={20} />
              もう一度聞く
            </button>
          )}
        </div>
      )}
      {answer && (
        <div className={s.feedback}>
          <b role="status">
            {stamp ? '旅の印をもらったよ！' : teach && answer.correct ? 'ありがとう、先生！' : result}
          </b>
          <p>
            「{target.key}」　{target.lower}
          </p>
          {listen && (
            <p>
              今回は{stoppedAt(target, answer.ms)}音{prior && ` ・ 前は${stoppedAt(target, prior.ms)}音`}
              {answer.hint ? '（聞き直し）' : ''}
            </p>
          )}
          {flick && answer.correct && <p>決まり字から {((answer.ms - threshold) / 1000).toFixed(2)} 秒</p>}
          {(stamp || (flick && answer.correct)) && <Scene id={target.id} stars={3} />}
          {stamp && <p>{place.note}</p>}
          {teach && answer.correct && !demo ? (
            <button
              type="button"
              className="primary"
              onClick={() => {
                setDemo('taken')
                reader.play()
              }}
            >
              うたちゃんの番
            </button>
          ) : teach || trip ? (
            <>
              {!answer.correct && (
                <button type="button" className="primary" onClick={retryRound}>
                  もう一度
                </button>
              )}
              <button type="button" className="secondary" onClick={exit}>
                {teach ? '先生にもどる' : '旅にもどる'}
              </button>
            </>
          ) : (
            <button type="button" className="primary" onClick={handleNext}>
              {index + 1 === count ? '結果を見る' : '次の歌へ'}
            </button>
          )}
        </div>
      )}
      {paused && (
        <Modal title="一時停止" close={resume}>
          <button type="button" className="primary" onClick={resume}>
            再開する
          </button>
          <button type="button" className="secondary" onClick={exit}>
            あそびをやめる
          </button>
        </Modal>
      )}
    </section>
  )
}
