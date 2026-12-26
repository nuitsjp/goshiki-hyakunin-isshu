async function _measure(page) {
  const browser = page.context().browser()
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  })
  try {
    const tab = await context.newPage()
    const session = await context.newCDPSession(tab)
    await session.send('Network.enable')
    await session.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 40,
      downloadThroughput: 1250000,
      uploadThroughput: 625000,
    })
    await session.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    await session.send('Performance.enable')
    await tab.addInitScript(() => {
      const m = { polls: 0 }
      const every = window.setInterval
      window.setInterval = (fn, ms, ...args) =>
        every(() => {
          if (ms === 40 && m.feedback) m.polls++
          fn(...args)
        }, ms)
      window.measure = m
      new PerformanceObserver((list) => {
        m.lcp = list.getEntries().at(-1).startTime
      }).observe({ type: 'largest-contentful-paint', buffered: true })
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...args) {
        m.play ??= performance.now()
        return start.apply(this, args)
      }
      const decoded = BaseAudioContext.prototype.decodeAudioData
      BaseAudioContext.prototype.decodeAudioData = async function (...args) {
        const audio = await decoded.apply(this, args)
        m.decoded = (m.decoded || 0) + 1
        m.pcm = (m.pcm || 0) + audio.length * audio.numberOfChannels * 4
        return audio
      }
      document.addEventListener(
        'click',
        (event) => {
          if (event.target.closest('button')?.textContent.includes('対戦をはじめる')) {
            m.click = performance.now()
            // 配札と読み順を固定して、同じ札の獲得を比べる。
            Math.random = () => 0.99999
          }
        },
        true,
      )
      document.addEventListener(
        'pointerdown',
        (event) => {
          if (event.target.closest('button[data-color]')) m.tap = performance.now()
        },
        true,
      )
      const observer = new MutationObserver(() => {
        if (!m.board && document.querySelectorAll('button[data-color]').length === 20) {
          m.board = performance.now()
          // 操作ツールの待機時間を混ぜず、配札直後に暗記を終える。
          document.querySelector('aside button').click()
        }
        if (m.tap && document.querySelector('[data-state="player"]')) {
          m.feedback = performance.now()
          observer.disconnect()
        }
      })
      observer.observe(document, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-state'],
      })
    })
    await tab.goto(page.url())
    const button = (name) => tab.getByRole('button', { name, exact: true })
    await button('対戦をはじめる').waitFor({ timeout: 12000 })
    await tab.waitForLoadState('networkidle')
    const home = await tab.evaluate(async () => {
      await document.fonts.ready
      const resources = performance.getEntriesByType('resource')
      const fonts = resources.filter((x) => x.name.endsWith('.woff2'))
      return {
        fcp: performance.getEntriesByName('first-contentful-paint')[0].startTime,
        lcp: window.measure.lcp,
        cssBytes: resources.filter((x) => x.name.endsWith('.css')).reduce((n, x) => n + x.encodedBodySize, 0),
        count: resources.length,
        bytes: resources.reduce((n, x) => n + x.encodedBodySize, 0),
        fonts: fonts.length,
        fontBytes: fonts.reduce((n, x) => n + x.encodedBodySize, 0),
      }
    })
    await button('対戦をはじめる').tap()
    await tab.getByText('読み上げ中').waitFor({ timeout: 10000 })
    await tab.locator('button[data-color]').first().tap()
    await tab.getByText('あなたが取りました').waitFor({ timeout: 3000 })
    const metrics = async () =>
      (await session.send('Performance.getMetrics')).metrics.find((x) => x.name === 'ScriptDuration').value
    const before = await metrics()
    await tab.waitForTimeout(2000)
    const script = ((await metrics()) - before) * 1000
    const battle = await tab.evaluate(() => {
      const m = window.measure
      const voices = performance.getEntriesByType('resource').filter((x) => x.name.endsWith('.mp3'))
      return {
        board: m.board - m.click,
        play: m.play - m.click,
        tap: m.feedback - m.tap,
        polls: m.polls,
        throughTapBytes: performance.getEntriesByType('resource').reduce((n, x) => n + x.encodedBodySize, 0),
        decoded: m.decoded,
        pcm: m.pcm,
        voiceBytes: voices.reduce((n, x) => n + x.encodedBodySize, 0),
      }
    })
    const result = { ...home, ...battle, script }
    if (!Object.values(result).every(Number.isFinite)) throw new Error(JSON.stringify(result))
    return result
  } finally {
    await context.close()
  }
}
