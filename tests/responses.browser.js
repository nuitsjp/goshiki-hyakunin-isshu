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
    const taps = await tab.evaluate(() => window.samples)
    if (taps.length !== 17) throw new Error(JSON.stringify(taps))
    return { taps }
  } finally {
    await ctx.close()
  }
}
