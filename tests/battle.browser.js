async function _playBattle(page) {
  // クリーンなセッションで、画面で確認した決まり字だけを頼りに対戦する。
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click({ timeout: 3000 })
  await page.reload()
  await click('遊び方')
  await page.keyboard.press('Escape')
  await click('青')
  const auto = page.getByRole('switch', { name: 'おまかせ' })
  if (!(await auto.isChecked())) await auto.click()
  await click('対戦をはじめる')
  await page.getByText('暗記時間').waitFor({ timeout: 8000 })
  await click('一時停止')
  await click('再開する')
  const cards = page.locator('button[data-color]')
  if ((await cards.count()) !== 20) throw new Error('配札が20枚ではありません')
  const labels = {}
  for (const card of await cards.all()) {
    await card.click()
    const key = await page.locator('aside strong').last().textContent()
    labels[key] = await card.getAttribute('aria-label')
  }
  if (Object.keys(labels).length !== 20) throw new Error('決まり字を確認できません')
  await click('暗記を終える')
  for (let i = 1; i <= 17; i++) {
    await page.getByText(`${i} / 17 首目`, { exact: true }).waitFor({ timeout: 3000 })
    const key = await page.waitForFunction(
      (keys) => {
        const text = document.querySelector('aside div div strong')?.textContent
        return keys.find((k) => text?.startsWith(k))
      },
      Object.keys(labels),
      { timeout: 3000 },
    )
    await click(labels[await key.jsonValue()])
    await page.getByText('あなたが取りました').waitFor({ timeout: 1500 })
    await click(i === 17 ? '結果を見る' : '次の歌へ')
  }
  await page.getByText('あなたの勝ち！').waitFor({ timeout: 3000 })
  const result = await page.locator('main').textContent()
  if (!result.includes('17') || !result.includes('0回')) throw new Error(result)
  const nextLevel = Number(result.match(/次は Lv\.(\d+)/)?.[1])
  if (!(nextLevel > 1)) throw Error('勝ったのにレベルが上がりません')
  await click('もう一度対戦')
  await page.getByText(`Lv.${nextLevel}`, { exact: true }).waitFor({ timeout: 3000 })
  await click('一時停止')
  await click('対戦をやめる')
  await page.reload()
  await click('成績')
  await page.getByText('1戦 1勝').waitFor({ timeout: 3000 })
  return result
}
