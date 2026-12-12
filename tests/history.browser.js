async function _history(page) {
  // 毎回、ほかの端末や利用者とは独立したブラウザー領域で計測する。
  const context = await page
    .context()
    .browser()
    .newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  try {
    const tab = await context.newPage()
    await tab.goto(page.url(), { waitUntil: 'networkidle' })
    await tab.evaluate(async () => {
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
      for (let d = 0; d < 365; d++) {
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
    })
    const client = await context.newCDPSession(tab)
    await client.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    await tab.reload()
    await tab.waitForFunction(() => Number(document.querySelector('input[type=range]')?.value) > 1, null, {
      timeout: 10000,
    })
    await tab.evaluate(() => document.fonts.ready)
    const samples = await tab.evaluate(async () => {
      const button = document.querySelector('button[aria-label="レベルを上げる"]')
      const slider = document.querySelector('input[type=range]')
      const initial = Number(slider.value)
      const values = []
      for (let i = 0; i < 21; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve))
        const start = performance.now()
        button.click()
        await Promise.resolve()
        if (Number(slider.value) !== initial + i + 1) throw Error('レベル変更が反映されません')
        if (i) values.push(performance.now() - start)
      }
      return values
    })
    await tab.getByRole('button', { name: '成績', exact: true }).click()
    await tab.getByText('1825戦 1825勝', { exact: true }).waitFor({ timeout: 4000 })
    return samples
  } finally {
    await context.close()
  }
}
