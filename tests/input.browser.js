async function _checkInput(page) {
  // スマートフォンでのタップと、キーボードでの札選びを確認する。
  const context = await page
    .context()
    .browser()
    .newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
    })
  const button = (screen, name) => screen.getByRole('button', { name, exact: true })
  try {
    const mobile = await context.newPage()
    await mobile.goto(page.url())
    const tap = (name) => button(mobile, name).tap({ timeout: 3500 })
    await tap('ピンク')
    await tap('レベルを上げる')
    await mobile.getByRole('switch', { name: 'おまかせ', checked: false }).tap()
    if ((await mobile.getByRole('slider').inputValue()) !== '1') throw Error('おまかせに戻せません')
    await tap('対戦をはじめる')
    await mobile.getByText('暗記時間').waitFor({ timeout: 6000 })
    const card = mobile.locator('button[data-color]').first()
    await card.tap()
    if ((await card.getAttribute('data-state')) !== 'peek') throw new Error('暗記中に札を確認できません')
    await tap('暗記を終える')
    await card.tap()
    const status = await mobile.getByRole('status').textContent()
    if (!/あなたが取りました|お手つき/.test(status)) throw new Error(status)
    if ((await mobile.locator('button[data-color]:disabled').count()) !== 20) {
      throw new Error('同じ歌で2回目のタップができます')
    }
    await tap('一時停止')
    await tap('対戦をやめる')
    await tap('練習')
    await tap('練習をはじめる')
    await tap('もう一度聞く')
    await tap('ヒント')
    await mobile.locator('button[data-color]').first().tap()
    await tap('次の歌へ')
    await mobile.getByText('2 / 20 首目').waitFor({ timeout: 2000 })
  } finally {
    await context.close()
  }

  await page.reload()
  await button(page, '練習').press('Enter')
  await button(page, '練習をはじめる').press('Space')
  await page.getByText('1 / 20 首目').waitFor({ timeout: 6000 })
  const first = page.locator('button[data-color]').first()
  await button(page, '音を消す').focus()
  await page.keyboard.press('Tab')
  if (!(await first.evaluate((el) => document.activeElement === el))) {
    throw new Error('Tabで1枚目の札に移動できません')
  }
  await page.keyboard.press('Space')
  await page.getByRole('status').waitFor({ timeout: 1800 })
  await button(page, '次の歌へ').press('Enter')
  await page.getByText('2 / 20 首目').waitFor({ timeout: 1800 })
  await first.press('Enter')
  await page.getByRole('status').waitFor({ timeout: 1800 })
  await button(page, '練習をやめる').press('Enter')
  return 'タップ、Tab、スペース、Enterでの操作を確認済み'
}
