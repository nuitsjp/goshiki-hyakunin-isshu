import type { Round } from './game'

export type Answer = {
  play?: 'teach' | 'listen' | 'flick' | 'trip'
  color: string
  id: number
  correct: boolean
  hint: boolean
  ms: number
  at: number
}

export type Result = {
  special?: 'pair' | 'echo'
  at?: number
  automatic?: boolean
  decider?: Round
  color: string
  level: number
  won: boolean
  player: number
  cpu: number
  rounds: Round[]
}

export type Entry = Result | Answer

export function battles(entries: Entry[]) {
  return entries.filter((entry): entry is Result => 'rounds' in entry && !entry.special)
}

// 履歴は新しい順。比較にはどちらも10問そろった区間だけを使う。
export function practiceSummary(history: Entry[], color: string) {
  let count = 0
  let correct = 0
  let previous = 0
  for (const entry of history) {
    if (entry.color !== color || 'rounds' in entry) continue
    if (entry.correct && !entry.hint) {
      if (count < 10) correct++
      else previous++
    }
    count++
    if (count === 20) break
  }
  return { count: Math.min(count, 10), correct, previous: count === 20 ? previous : null }
}

const DATABASE_NAME = 'goshiki-hyakunin-isshu-records'
const STORE_NAME = 'results'

export function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open(DATABASE_NAME, 2)
    } catch (error) {
      reject(error)
      return
    }

    request.onupgradeneeded = ({ oldVersion }) => {
      const db = request.result
      if (oldVersion === 0) db.createObjectStore(STORE_NAME, { autoIncrement: true })
      db.createObjectStore('profiles', { keyPath: 'player' })
      db.createObjectStore('history', { keyPath: ['player', 'seq'] })
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      database.onversionchange = () => database.close()
      resolve(database)
    }
  })
}

export async function saveResult(result: Entry): Promise<void> {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      transaction.objectStore(STORE_NAME).add(result)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

export async function loadResults(): Promise<Entry[]> {
  const database = await openDatabase()
  try {
    return await new Promise<Entry[]>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly')
      const request = transaction.objectStore(STORE_NAME).getAll()
      request.onsuccess = () => resolve([...(request.result as Entry[])].reverse())
      request.onerror = () => reject(request.error)
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

export function summarize(results: Result[], color: string) {
  const played = results.filter((result) => result.color === color)
  const won = played.filter((result) => result.won)
  return {
    games: played.length,
    wins: won.length,
    highest: won.reduce((best, match) => Math.max(best, match.level), 0),
  }
}
