import { useEffect, useState } from 'react'
import type { Reader } from './sound'

// 音声の準備が完了した歌だけを再生・判定の対象にする。
export function useTrack(reader: Pick<Reader, 'load'>, id: number, next?: number) {
  const [loaded, setLoaded] = useState<number>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (failed) return
    let active = true
    reader.load(id, next).then(
      () => {
        if (active) setLoaded(id)
      },
      () => {
        if (active) setFailed(true)
      },
    )
    return () => {
      active = false
    }
  }, [reader, id, next, failed])

  function retry() {
    setFailed(false)
  }
  return { ready: loaded === id, failed, retry }
}

export function TrackError({ retry, exit }: { retry: () => void; exit: () => void }) {
  return (
    <section className="message">
      <p role="alert">音声を読み込めませんでした。通信を確認してもう一度お試しください。</p>
      <button type="button" className="primary" onClick={retry}>
        もう一度読み込む
      </button>
      <button type="button" className="secondary" onClick={exit}>
        ホームに戻る
      </button>
    </section>
  )
}
