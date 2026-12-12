async function _checkLayout(page) {
  // 各色の読み込み、文字の欠けと画面内への収まり、試合の開始・中断を確かめる。
  const sizes = [
    [320, 568, '青', 'はじめて'],
    [568, 320, 'オレンジ', 'ふつう'],
    [600, 600, 'オレンジ', '名人'],
    [375, 667, 'ピンク', 'かけだし'],
    [390, 844, 'オレンジ', '名人'],
    [667, 375, 'オレンジ', 'ふつう'],
    [844, 390, '黄', 'つよい'],
    [768, 1024, '緑', '名人'],
    [1024, 768, '黄', 'かけだし'],
    [1280, 800, '緑', 'はじめて'],
    [1440, 900, '青', 'つよい'],
  ]
  const click = (name) => page.getByRole('button', { name, exact: true }).click({ timeout: 3500 })
  await page.reload()
  const failures = []
  for (const [width, height, color, level] of sizes) {
    await page.setViewportSize({ width, height })
    await click(color)
    await click(level)
    await click('対戦をはじめる')
    await page.getByText('暗記時間').waitFor({ timeout: 5000 })
    await page.evaluate(() => document.fonts.ready)
    const issues = await page.evaluate((color) => {
      const result = []
      if (
        document.documentElement.scrollWidth > innerWidth ||
        document.documentElement.scrollHeight > innerHeight + 1
      )
        result.push('スクロールが必要')
      const levelName = document.querySelector('aside > div > div:last-child')
      const label = document.createRange()
      label.setStart(levelName, 0)
      label.setEndBefore(levelName.querySelector('b'))
      if (
        label.getBoundingClientRect().height >
        1.75 * Number.parseFloat(getComputedStyle(levelName).fontSize)
      )
        result.push('強さの名前が改行される')
      const cards = document.querySelectorAll('button[data-color]')
      if (cards.length !== 20 || cards[0].dataset.color !== color) result.push('配札')
      for (const card of cards) {
        const text = card.querySelector('span span')
        const rect = card.getBoundingClientRect()
        if (Number.parseFloat(getComputedStyle(text).fontSize) < 16) result.push('文字が16px未満')
        if (Math.min(rect.width, rect.height) < 44) result.push('44px未満の札')
        if (card.textContent.replace(/\s/g, '') !== card.getAttribute('aria-label').replace(/\s/g, ''))
          result.push('欠字')
        const range = document.createRange()
        range.selectNodeContents(card.firstElementChild)
        for (const line of range.getClientRects()) {
          if (
            line.top < rect.top - 1 ||
            line.bottom > rect.bottom + 1 ||
            line.left < rect.left - 1 ||
            line.right > rect.right + 1
          )
            result.push('はみ出し')
        }
      }
      return [...new Set(result)]
    }, color)
    if (issues.length) failures.push({ width, height, issues })
    await click('暗記を終える')
    await page.getByText('読み上げ中').waitFor({ timeout: 2500 })
    await click('一時停止')
    await click('対戦をやめる')
  }
  if (failures.length) throw new Error(JSON.stringify(failures))
  return `${sizes.length}画面で確認済み`
}
