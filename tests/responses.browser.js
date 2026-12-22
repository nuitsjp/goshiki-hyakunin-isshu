async function _turns(page) {
  const ctx = await page
    .context()
    .browser()
    .newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    })
  try {
    const tab = await ctx.newPage()
    const cdp = await ctx.newCDPSession(tab)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 40,
      downloadThroughput: 1250000,
      uploadThroughput: 625000,
    })
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    await tab.addInitScript(() => {
      window.samples = []
      // 札のDOM更新とは別に、対戦開始から結果表示までの描画を含む操作時間を調べる。
      window.slowestEvent = 0
      window.shiftSum = 0
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.interactionId) window.slowestEvent = Math.max(window.slowestEvent, entry.duration)
        }
      }).observe({ type: 'event', durationThreshold: 16 })
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.shiftSum += entry.value
        }
      }).observe({ type: 'layout-shift' })
      let tapped
      document.addEventListener(
        'click',
        (event) => {
          if (event.target.closest('button')?.textContent.includes('対戦をはじめる'))
            Math.random = () => 0.99999
        },
        true,
      )
      document.addEventListener(
        'pointerdown',
        (event) => {
          if (event.target.closest('button[data-color]')) tapped = performance.now()
        },
        true,
      )
      new MutationObserver(() => {
        if (tapped && document.querySelector('[data-state="player"]')) {
          window.samples.push(performance.now() - tapped)
          tapped = undefined
        }
      }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-state'] })
    })
    await tab.goto(page.url(), { waitUntil: 'networkidle' })
    const tap = (name) => tab.getByRole('button', { name, exact: true }).tap({ timeout: 7000 })
    await tap('対戦をはじめる')
    await tap('暗記を終える')
    for (let i = 0; i < 17; i++) {
      await tab.getByText('読み上げ中').waitFor({ timeout: 4000 })
      await tab.locator('button[data-color]').first().tap({ timeout: 1500 })
      await tab.getByText('あなたが取りました').waitFor({ timeout: 1200 })
      await tap(i === 16 ? '結果を見る' : '次の歌へ')
    }
    await tab.getByText('あなたの勝ち！').waitFor({ timeout: 1800 })
    // 最後のタップに対する描画後、計測結果が届くまで待つ。
    const result = await tab.evaluate(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return { taps: window.samples, slowestEvent: window.slowestEvent, shiftSum: window.shiftSum }
    })
    if (result.taps.length !== 17 || !result.slowestEvent) throw new Error(JSON.stringify(result))
    return result
  } finally {
    await ctx.close()
  }
}
