async function _checkLayout(page) {
  // 各色の読み込み、文字の欠けと画面内への収まり、試合の開始・中断を確かめる。
  const sizes = [
    [320, 568, '青', 1],
    [568, 320, 'オレンジ', 50],
    [600, 600, 'オレンジ', 100],
    [375, 667, 'ピンク', 10],
    [390, 844, 'オレンジ', 100],
    [667, 375, 'オレンジ', 50],
    [844, 390, '黄', 75],
    [768, 1024, '緑', 100],
    [1024, 768, '黄', 10],
    [1280, 800, '緑', 1],
    [1440, 900, '青', 75],
  ]
  const click = (name) => page.getByRole('button', { name, exact: true }).click({ timeout: 3500 })
  await page.reload()
  const failures = []
  for (const [width, height, color, level] of sizes) {
    await page.setViewportSize({ width, height })
    await click('成績')
    await click('練習の記録')
    const stats = await page.getByRole('group', { name: 'オレンジの練習成績' }).evaluate((row) => {
      const label = document.createRange()
      label.selectNodeContents(row.firstElementChild.lastChild)
      const issues = []
      if (label.getClientRects().length > 1) issues.push('色名の折り返し')
      for (const item of row.querySelectorAll('div, button, small, span:not(:empty)')) {
        if (Number.parseFloat(getComputedStyle(item).fontSize) < 16) {
          issues.push('練習成績の文字が16px未満')
          break
        }
      }
      if (row.scrollWidth > row.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth)
        issues.push('練習成績のはみ出し')
      return issues
    })
    if (stats.length) failures.push({ width, height, issues: stats })
    for (const [label, cta] of [
      ['練習', '練習をはじめる'],
      ['対戦', '対戦をはじめる'],
    ]) {
      await click(label)
      const issues = await page.getByRole('button', { name: cta, exact: true }).evaluate((button) => {
        const problems = []
        if (document.documentElement.scrollWidth > innerWidth) problems.push('横スクロール')
        if (button.getBoundingClientRect().bottom + scrollY > innerHeight) problems.push('開始ボタンが画面外')
        return problems
      })
      if (issues.length) failures.push({ width, height, label, issues })
    }
    await click(color)
    const slider = page.getByRole('slider', { name: '相手のレベル' })
    await slider.fill(String(level))
    if ((await slider.inputValue()) !== String(level)) throw new Error('レベルを変更できない')
    await click('対戦をはじめる')
    await page.getByText('暗記時間').waitFor({ timeout: 5000 })
    await page.evaluate(() => document.fonts.ready)
    await page.getByText(`Lv.${level}`, { exact: true }).waitFor({ timeout: 1500 })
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
        Math.max(30, 1.75 * Number.parseFloat(getComputedStyle(levelName).fontSize))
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
