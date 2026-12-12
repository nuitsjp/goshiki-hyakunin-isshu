export type Result = {
  color: string
  level: number
  won: boolean
  player: number
  cpu: number
  rounds: {
    id: number
    taken: boolean
    fault: boolean
    ms: number | null
  }[]
}

type CardSummary = {
  taken: number
  missed: number
  faults: number
}

const DATABASE_NAME = 'goshiki-hyakunin-isshu-records'
const STORE_NAME = 'results'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open(DATABASE_NAME, 1)
    } catch (error) {
      reject(error)
      return
    }

    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME, { autoIncrement: true })
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      database.onversionchange = () => database.close()
      resolve(database)
    }
  })
}

export async function saveResult(result: Result): Promise<void> {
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

export async function loadResults(): Promise<Result[]> {
  const database = await openDatabase()
  try {
    return await new Promise<Result[]>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly')
      const request = transaction.objectStore(STORE_NAME).getAll()
      request.onsuccess = () => resolve([...(request.result as Result[])].reverse())
      request.onerror = () => reject(request.error)
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

export function summarize(
  results: Result[],
  color: string,
): {
  games: number
  wins: number
  cleared: number[]
  weak: number[]
} {
  const matchingResults = results.filter((result) => result.color === color)
  const clearedLevels = new Set<number>()
  const cards = new Map<number, CardSummary>()
  let wins = 0

  for (const result of matchingResults) {
    if (result.won) {
      wins += 1
      clearedLevels.add(result.level)
    }

    for (const round of result.rounds) {
      const card = cards.get(round.id) ?? { taken: 0, missed: 0, faults: 0 }
      if (round.taken) {
        card.taken += 1
      } else {
        card.missed += 1
      }
      if (round.fault) {
        card.faults += 1
      }
      cards.set(round.id, card)
    }
  }

  const weak = [...cards.entries()]
    .filter(([, card]) => card.missed > card.taken)
    .sort(([firstId, first], [secondId, second]) => {
      const difference = second.missed - second.taken - (first.missed - first.taken)
      if (difference !== 0) return difference
      if (second.faults !== first.faults) return second.faults - first.faults
      return firstId - secondId
    })
    .map(([id]) => id)

  return {
    games: matchingResults.length,
    wins,
    cleared: [...clearedLevels].sort((first, second) => first - second),
    weak,
  }
}
