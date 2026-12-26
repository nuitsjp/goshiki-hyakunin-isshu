import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { serialize } from 'node:v8'
import { IDBFactory } from 'fake-indexeddb'
import { openDB } from 'idb'
import { createServer } from 'vite'
import { buildDataset } from './storage.mjs'
import { blockSize, pack } from '../src/packed.ts'
import { bytes, hex } from '../src/syncTypes.ts'

// Node.js でアプリと同じモジュールを読み込む。計測中は通信せず、D1 の返信形式を再現する。
const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true },
})
const { openPlayer, importGuest, readPlayer, synchronize } = await vite.ssrLoadModule('/src/cloud.ts')
await vite.close()

const days = Number(process.argv[2] ?? 365)
const { entries } = buildDataset({ players: 1, days }).users[0]
const profile = { owner: 'test', player: 1 }
const binary = []
for (let i = 0; i < entries.length; i += blockSize) binary.push(pack(entries.slice(i, i + blockSize)))
const encoded = binary.map((data) => Buffer.from(data).toString('hex'))

async function measure() {
  globalThis.indexedDB = new IDBFactory()
  await openPlayer(profile)
  const db = await openDB('goshiki-hyakunin-isshu-records', 2)
  const tx = db.transaction('results', 'readwrite')
  for (const entry of entries) tx.store.add(entry)
  await tx.done

  const start = performance.now()
  await importGuest(profile, entries.length)
  const prepareMs = performance.now() - start
  const queueBytes = serialize((await db.get('profiles', profile.player)).queue).byteLength
  let requests = 0
  let uploadBytes = 0
  const syncStart = performance.now()
  await synchronize(profile, async (input) => {
    requests++
    uploadBytes += Buffer.byteLength(JSON.stringify(input))
    return {
      blocks: input.blocks.map(({ key, data }, i) => ({
        key,
        data: data.toUpperCase(),
        seq: input.after + i + 1,
      })),
      levels: [],
      more: false,
    }
  })
  const syncMs = performance.now() - syncStart
  const readStart = performance.now()
  const result = await readPlayer(profile)
  const readMs = performance.now() - readStart
  assert.deepEqual(result.history, entries.toReversed())
  assert.equal(await db.count('results'), 0)
  db.close()

  const hexStart = performance.now()
  const sent = binary.map(hex)
  const hexMs = performance.now() - hexStart
  const bytesStart = performance.now()
  const restored = encoded.map(bytes)
  const bytesMs = performance.now() - bytesStart
  assert.deepEqual(sent, encoded)
  assert.deepEqual(restored, binary)
  return {
    prepareMs,
    syncMs,
    importMs: prepareMs + syncMs,
    readMs,
    queueBytes,
    requests,
    uploadBytes,
    hexMs,
    bytesMs,
  }
}

await measure()
const samples = []
for (let i = 0; i < 5; i++) samples.push(await measure())
const median = {}
for (const key of Object.keys(samples[0])) {
  median[key] = samples.map((s) => s[key]).sort((a, b) => a - b)[2]
}
console.log(JSON.stringify({ entries: entries.length, median, samples }))
