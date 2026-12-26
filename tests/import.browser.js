async function _import(page) {
  const origin = 'http://localhost:8788'
  const days = page.url() === `${origin}/?year` ? 365 : 30
  const games = days * 5
  if (days === 30 && page.url() !== `${origin}/`) throw Error('専用のローカル環境で実行してください。')
  const ctx = await page
    .context()
    .browser()
    .newContext({ storageState: '.playwright-cli/karuta-test-one.json' })
  const tab = await ctx.newPage()
  const name = '引継テスト'
  tab.setDefaultTimeout(7500)
  const click = (label) => tab.getByRole('button', { name: label, exact: true }).click()
  let created = false
  try {
    await tab.goto(origin, { waitUntil: 'networkidle' })
    if (!(await tab.evaluate(async () => (await (await fetch('/api/family')).json())?.players.length === 0)))
      throw Error('プロフィールのないテスト用家族が必要です。')
    await tab.evaluate(async (days) => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('goshiki-hyakunin-isshu-records')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      const tx = db.transaction('results', 'readwrite')
      const store = tx.objectStore('results')
      const rounds = Array.from({ length: 17 }, (_, i) => ({
        id: i + 1,
        taken: i < 9,
        fault: false,
        ms: i < 9 ? 1200 + i * 50 : null,
      }))
      for (let d = 0; d < days; d++) {
        const day = Date.UTC(2025, 0, 1 + d)
        for (let i = 0; i < 50; i++)
          store.add({
            id: 1 + (i % 20),
            color: '青',
            at: day + i * 6000,
            correct: i % 3 !== 0,
            hint: i % 7 === 0,
            ms: 1500,
          })
        for (let i = 0; i < 5; i++)
          store.add({
            color: '青',
            level: 30,
            player: 9,
            cpu: 8,
            won: true,
            automatic: true,
            rounds,
            at: day + 400000 + i * 200000,
          })
      }
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve
        tx.onabort = () => reject(tx.error)
      })
      db.close()
    }, days)

    await tab.goto(`${origin}/?family`)
    await tab.getByRole('textbox', { name: 'プロフィール名' }).fill(name)
    await click('プロフィールを作る')
    await tab.getByRole('dialog').waitFor({ state: 'hidden' })
    created = true
    await click('おうちの設定')
    await click(`${name}へ取り込む`)
    const client = await ctx.newCDPSession(tab)
    await client.send('Network.enable')
    await client.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 40,
      downloadThroughput: 1250000,
      uploadThroughput: 625000,
    })
    let requests = 0,
      bytes = 0
    tab.on('request', (req) => {
      if (req.url().endsWith('/sync')) {
        requests++
        bytes += req.postDataBuffer().length
      }
    })
    const start = Date.now()
    await click('取り込む')
    await tab.getByRole('dialog').waitFor({ state: 'hidden', timeout: 90000 })
    const elapsed = Date.now() - start
    await click('成績')
    await tab.getByText(`${games}戦 ${games}勝`, { exact: true }).waitFor()
    const check = await tab.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const req = indexedDB.open('goshiki-hyakunin-isshu-records')
        req.onsuccess = () => resolve(req.result)
      })
      const read = (store) =>
        new Promise((resolve) => {
          const req = db.transaction(store).objectStore(store).getAll()
          req.onsuccess = () => resolve(req.result)
        })
      const history = await read('history')
      const guest = await read('results')
      db.close()
      return {
        blocks: history.length,
        entries: history.reduce((n, row) => n + row.data[2], 0),
        guest: guest.length,
      }
    })
    if (check.entries !== days * 55 || check.guest || check.blocks !== Math.ceil((days * 55) / 50))
      throw Error(JSON.stringify(check))
    // 計測した端末のIndexedDBを共有せず、もう一つのセッションから再取得する。
    const other = await page
      .context()
      .browser()
      .newContext({ storageState: '.playwright-cli/karuta-test-two.json' })
    try {
      const second = await other.newPage()
      second.setDefaultTimeout(20000)
      await second.goto(`${origin}/?family`)
      await second.getByRole('button', { name, exact: true }).click()
      await second.getByRole('dialog').waitFor({ state: 'hidden' })
      await second.getByRole('button', { name: '成績', exact: true }).click()
      await second.getByText(`${games}戦 ${games}勝`, { exact: true }).waitFor()
      const contents = () => {
        return new Promise((resolve, reject) => {
          const req = indexedDB.open('goshiki-hyakunin-isshu-records')
          req.onerror = () => reject(req.error)
          req.onsuccess = () => {
            const db = req.result
            const read = db.transaction('history').objectStore('history').getAll()
            read.onerror = () => reject(read.error)
            read.onsuccess = () => resolve(read.result.map(({ seq, data }) => [seq, ...data]))
            db.close()
          }
        })
      }
      if (JSON.stringify(await second.evaluate(contents)) !== JSON.stringify(await tab.evaluate(contents)))
        throw Error('別の端末で復元した成績が一致しません。')
    } finally {
      await other.close()
    }
    return { requests, bytes, elapsed, ...check }
  } finally {
    if (created)
      await tab.evaluate(async (name) => {
        const family = await (await fetch('/api/family')).json()
        const player = family.players.find((p) => p.name === name)
        if (player)
          await fetch(`/api/players/${player.id}`, {
            method: 'DELETE',
            headers: { 'content-type': 'application/json', 'x-karuta-user': family.id },
          })
      }, name)
    await ctx.close()
  }
}
