async function _growth(page) {
  // いつも新しい成績で始め、画面に表示された歌だけを使って解答する。
  const ctx = await page
    .context()
    .browser()
    .newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  try {
    const tab = await ctx.newPage()
    const errors = []
    tab.on('pageerror', (error) => errors.push(error.message))
    const cdp = await ctx.newCDPSession(tab)
    await cdp.send('Performance.enable')
    const scriptMs = {}
    let previous = 0
    const split = async (name) => {
      const { metrics } = await cdp.send('Performance.getMetrics')
      const now = metrics.find((m) => m.name === 'ScriptDuration').value * 1000
      scriptMs[name] = now - previous
      previous = now
    }
    await tab.goto(page.url())
    await split('初期化')
    const button = (name) => tab.getByRole('button', { name, exact: true })
    const tap = (name) => button(name).tap({ timeout: 4000 })
    const see = async (label) => {
      try {
        await tab.getByText(label, { exact: true }).first().waitFor({ timeout: 5000 })
      } catch {
        throw Error(`「${label}」が見つかりません。表示内容 ${await tab.locator('main').textContent()}`)
      }
    }
    const slider = tab.getByRole('slider')
    const auto = tab.getByRole('switch', { name: 'おまかせ' })
    await see('Lv.1')
    await slider.fill('67')
    await tab.reload()
    await see('Lv.67')
    if (await auto.isChecked()) throw Error('手動設定が消えました')
    await tap('ピンク')
    await see('Lv.1')
    await tap('青')
    await see('Lv.67')
    await auto.tap()
    await see('Lv.1')
    await split('設定と再読込')
    await tap('図鑑')
    const answers = await tab
      .locator('button[aria-label^="「"]')
      .evaluateAll((nodes) =>
        Object.fromEntries(
          nodes.map((el) => [el.querySelector('b').textContent, el.lastElementChild.textContent]),
        ),
      )
    if (Object.keys(answers).length !== 20) throw Error('図鑑の札が20枚揃いません')
    await split('図鑑')
    await tap('対戦')
    await tab.getByText('今日のミッション').tap()
    await tap('3枚だけ練習')
    for (let i = 0; i < 2; i++) {
      for (let q = 1; q <= 3; q++) {
        await see(`${q} / 3 首目`)
        const key = await tab.getByRole('heading').textContent()
        await tap(answers[key])
        await see('正解！')
        await tap(q === 3 ? '結果を見る' : '次の歌へ')
      }
      await see('2 / 3')
      if (i === 0) await tap('もう一度練習')
    }
    await split('ミッションと3枚練習2回')
    await tap('この色で対戦')
    await see('暗記時間')
    await see('Lv.2')
    await tap('暗記を終える')
    for (let i = 0; i < 17; i++) {
      await see(`${i + 1} / 17 首目`)
      const key = await tab.waitForFunction(
        (keys) => {
          const read = document.querySelector('aside div div strong')?.textContent
          return keys.find((k) => read?.startsWith(k))
        },
        Object.keys(answers),
        { timeout: 3500 },
      )
      await tap(answers[await key.jsonValue()])
      await see('あなたが取りました')
      await tap(i === 16 ? '結果を見る' : '次の歌へ')
    }
    await see('ぜんぶ達成！')
    await see('あなたの勝ち！')
    await split('対戦と結果')
    const level = await tab.getByText(/次は Lv\./).textContent()
    await tab.reload()
    await see('ぜんぶ達成！')
    await see(level.match(/Lv\.\d+/)[0])
    await tap('図鑑')
    const count = await tab.getByRole('progressbar').first().getAttribute('aria-label')
    if (Number(count.match(/\d+/)?.[0]) < 17) throw Error('図鑑の記録を読み直せません')
    await split('図鑑復元')
    const firstKey = Object.keys(answers)[0]
    await tap(`「${firstKey}」を練習`)
    await see('1 / 1 首目')
    await tap('ヒント')
    const options = tab.locator('button[data-color]')
    await options.nth((await options.first().getAttribute('aria-label')) === answers[firstKey] ? 1 : 0).tap()
    await see('おしい！')
    await tap('練習をやめる')
    await tab.reload()
    await tap('図鑑')
    await see('復習')
    await tap('復習の札を練習（1枚）')
    await see('1 / 1 首目')
    await tap(answers[firstKey])
    await tap('結果を見る')
    await tap('ホームに戻る')
    await tap('図鑑')
    if (await tab.getByText('復習', { exact: true }).count()) throw Error('復習印が消えません')
    await split('1枚練習と復習')
    await tap('成績')
    await tap('練習の記録')
    await see('7 / 8問')
    await see('88%')
    await tap('オレンジを3枚練習')
    await see('1 / 3 首目')
    if ((await tab.locator('button[data-color="オレンジ"]').count()) !== 4)
      throw Error('練習成績から選んだ色で始まりません')
    await split('練習成績と別色')
    if (errors.length) throw Error(errors.join('\n'))
    return { scriptMs, level, count, missions: 3, review: '練習の中断・再開と復習を確認' }
  } finally {
    await ctx.close()
  }
}
