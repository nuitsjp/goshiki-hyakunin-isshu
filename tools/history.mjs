import { createServer } from 'vite'
import { buildDataset } from './storage.mjs'

// 比較対象の作業ツリーを引数で指定できる。各回とも同じ履歴を使う。
const vite = await createServer({
  root: process.argv[2] ?? '.',
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true },
})
const { rivals, teacher, visited } = await vite.ssrLoadModule('/src/outings.ts')
const { book, daily } = await vite.ssrLoadModule('/src/progress.ts')
const { catalog } = await vite.ssrLoadModule('/src/catalog.ts')
const { default: timings } = await vite.ssrLoadModule('/src/data/timing.json')
const { battles, practiceSummary, summarize } = await vite.ssrLoadModule('/src/records.ts')
await vite.close()
const poems = catalog(timings)
const cards = poems.slice(0, 20)
const history = buildDataset({ players: 1, days: 365 }).users[0].entries.reverse()
const now = history[0].at + 10 * 86400000
const results = battles(history)
const operations = {
  rivals: () => rivals(history, '青', now),
  visited: () => visited(history),
  teacher: () => teacher(history, now),
  book: () => book(poems, history),
  daily: () => daily(cards, history, now),
  practice: () => practiceSummary(history, '青'),
  stats: () => summarize(results, '青'),
}
console.log({ entries: history.length, battles: results.length })
for (const [label, run] of Object.entries(operations)) {
  const batches = []
  for (let i = 0; i < 41; i++) {
    const start = performance.now()
    for (let j = 0; j < 20; j++) run()
    if (i >= 10) batches.push(((performance.now() - start) * 1000) / 20)
  }
  console.log(label, batches.sort((a, b) => a - b)[15].toFixed(2), 'µs')
}
