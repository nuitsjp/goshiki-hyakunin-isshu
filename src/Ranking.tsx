import type { Color } from './game'
import s from './Study.module.css'

type Course = { color: Color; reverse: boolean; rankingId?: string }
type Time = { ms: number; at: number }

export function formatTime(ms: number) {
  const ticks = Math.floor(ms / 10)
  return `${Math.floor(ticks / 6000)}:${String(Math.floor(ticks / 100) % 60).padStart(2, '0')}.${String(ticks % 100).padStart(2, '0')}`
}

function key({ color, reverse, rankingId }: Course) {
  return `karuta:practice:${rankingId}:${color}:${reverse ? 'lower' : 'upper'}`
}

function read(course: Course): Time[] {
  return JSON.parse(localStorage.getItem(key(course)) ?? '[]')
}

export function saveTime(course: Course, ms: number) {
  const times = [...read(course), { ms, at: Date.now() }].sort((a, b) => a.ms - b.ms)
  localStorage.setItem(key(course), JSON.stringify(times.slice(0, 5)))
}

export function Ranking(course: Course) {
  let times: Time[]
  try {
    times = read(course)
  } catch {
    return <p role="alert">ランキングを読み込めませんでした。</p>
  }
  return (
    <section className={s.ranking} aria-label="タイムランキング">
      <h3>
        {course.color}・{course.reverse ? '下の句から' : '上の句から'}・全20枚
      </h3>
      <p>この端末の自己ベスト TOP 5</p>
      {times.length === 0 && <p>20枚取り切ると記録が残ります。</p>}
      {times.map(({ ms, at }, i) => (
        <div key={at}>
          <b>{i + 1}位</b>
          <strong>{formatTime(ms)}</strong>
          <span>{new Date(at).toLocaleDateString('ja-JP')}</span>
        </div>
      ))}
    </section>
  )
}
