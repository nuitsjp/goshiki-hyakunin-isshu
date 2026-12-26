async function _practice(page) {
  const ctx = await page
    .context()
    .browser()
    .newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    })
  try {
    const tab = await ctx.newPage()
    tab.setDefaultTimeout(6000)
    const cdp = await ctx.newCDPSession(tab)
    await cdp.send('Performance.enable')
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    const script = async () =>
      (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ScriptDuration').value * 1000
    await tab.addInitScript(() => {
      Math.random = () => 0.99999
      const create = document.createElement.bind(document)
      window.fuda = 0
      document.createElement = (...args) => {
        const node = create(...args)
        if (args[0] === 'button')
          queueMicrotask(() => {
            if (node.hasAttribute('data-color')) window.fuda++
          })
        return node
      }
    })
    await tab.goto(page.url(), { waitUntil: 'networkidle' })
    const click = (name) => tab.getByRole('button', { name, exact: true }).click()
    const samples = {}
    const measure = async (key, action) => {
      const start = await script()
      await action()
      samples[key] = (await script()) - start
    }
    for (const label of ['音を消す', '音を出す', 'ピンク', '青', '練習']) {
      await measure(label, () => click(label))
    }
    for (const label of ['共有', '遊び方', 'おうちの設定']) {
      await measure(label, async () => {
        await click(label)
        await tab.getByRole('dialog').waitFor()
      })
      if (label === 'おうちの設定') {
        for (const name of ['kira', 'ludo', 'nanami', 'fola']) {
          await measure(name, async () => {
            await tab.locator('select').selectOption(name)
            await tab.locator(`audio[src*="/${name}/"]`).evaluate(async (el) => {
              await el.play()
              el.pause()
            })
          })
        }
      }
      await click('閉じる')
    }
    for (const direction of ['上の句から', '下の句から']) {
      await click(direction)
      await tab.evaluate(() => {
        window.fuda = 0
      })
      await measure(direction, async () => {
        await click('練習をはじめる')
        for (let i = 0; i < 20; i++) {
          await tab.getByText(`${i + 1} / 20 首目`, { exact: true }).waitFor()
          if ((await tab.locator('button[data-color]').count()) !== 20 - i) throw Error('残り札が不一致')
          const card = tab.locator('button[data-color]').first()
          if (page.url().endsWith('?touch')) await card.tap()
          else await card.press('Enter')
        }
        await tab.getByText('20 / 20', { exact: true }).waitFor()
      })
      samples[`${direction}の札生成数`] = await tab.evaluate(() => window.fuda)
      await click('ホームに戻る')
      await measure(`${direction}ランキング`, async () => {
        await click('ランキング')
        await tab.getByText('1位').waitFor()
      })
      await click('閉じる')
    }
    await measure('成績', () => click('成績'))
    await measure('練習成績', () => click('練習の記録'))
    return samples
  } finally {
    await ctx.close()
  }
}
