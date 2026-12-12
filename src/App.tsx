import { useEffect, useState } from 'react'
import { Lobby, type Selection } from './Lobby'
import { Arena } from './Arena'
import { Practice, Results } from './Study'
import { Reader } from './sound'
import { loadResults, saveResult, type Result } from './records'
import type { Poem } from './game'

type Screen = 'home' | 'loading' | 'error' | { reader: Reader } | { result: Result }

export function App({ poems }: { poems: Poem[] }) {
  const [screen, setScreen] = useState<Screen>('home')
  const [selection, setSelection] = useState<Selection>({ mode: 'battle', color: '青', level: 3 })
  const [results, setResults] = useState<Result[]>([])
  const [muted, setMuted] = useState(false)
  const [storageProblem, setStorageProblem] = useState(false)
  const reader = typeof screen === 'object' && 'reader' in screen ? screen.reader : undefined
  const cards = poems.filter((card) => card.color === selection.color)

  useEffect(() => {
    loadResults()
      .then(setResults)
      .catch(() => setStorageProblem(true))
  }, [])

  useEffect(
    () => () => {
      reader?.close()
    },
    [reader],
  )

  async function start(request: Selection) {
    setSelection(request)
    setScreen('loading')
    let voice: Reader | undefined
    try {
      voice = new Reader()
      voice.mute(muted)
      const deck = poems.filter((card) => card.color === request.color)
      await voice.load(request.ids ?? deck.map((card) => card.id))
      setScreen({ reader: voice })
    } catch {
      voice?.close()
      setScreen('error')
    }
  }

  function finish(result: Result) {
    setScreen({ result })
    setResults((current) => [result, ...current])
    saveResult(result).catch(() => setStorageProblem(true))
  }

  function toggle() {
    reader?.mute(!muted)
    setMuted(!muted)
  }

  function home() {
    setScreen('home')
  }

  function view() {
    if (screen === 'home') {
      return <Lobby initial={selection} start={start} results={results} muted={muted} toggle={toggle} />
    }
    if (screen === 'loading')
      return (
        <main className="message" role="status">
          <img src="/fan.svg" alt="" width="64" />
          読み上げを準備しています…
        </main>
      )
    if (screen === 'error')
      return (
        <main className="message">
          <p role="alert">音声を読み込めませんでした。通信を確認してもう一度お試しください。</p>
          <button type="button" className="secondary" onClick={home}>
            ホームに戻る
          </button>
        </main>
      )
    if ('result' in screen) {
      return (
        <Results
          result={screen.result}
          cards={cards}
          home={home}
          repeat={() => start(selection)}
          study={(ids) => start({ ...selection, mode: 'practice', ids })}
        />
      )
    }
    const session = { reader: screen.reader, muted, toggle, exit: home, cards }
    return selection.mode === 'battle' ? (
      <Arena {...session} level={selection.level} done={finish} />
    ) : (
      <Practice {...session} ids={selection.ids} />
    )
  }

  return (
    <>
      {storageProblem && !reader && (
        <div role="alert" className="warning">
          このブラウザーでは成績の読み込みか保存に失敗しました。
        </div>
      )}
      {view()}
    </>
  )
}
