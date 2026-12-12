async function _adventure(page) {
  const ctx = await page
    .context()
    .browser()
    .newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const tab = await ctx.newPage()
  const errors = []
  tab.on('pageerror', (e) => errors.push(e.message))
  tab.setDefaultTimeout(6500)
  const button = (name) => tab.getByRole('button', { name, exact: true })
  const tap = (name) => button(name).tap()
  const see = (text) => tab.getByText(text, { exact: true }).first().waitFor()
  const back = async (name) => {
    await tap(name)
    await tap('あそび一覧')
  }
  try {
    // 順序だけを固定し、解答には図鑑の取り札を使う。保存領域は毎回空で始める。
    await tab.addInitScript(() => {
      Math.random = () => 0.9999
    })
    await tab.goto(page.url())
    await tap('図鑑')
    const answers = await tab
      .locator('button[aria-label^="「"]')
      .evaluateAll((nodes) => nodes.map((el) => el.lastElementChild.textContent))
    if (answers.length !== 20) throw Error('青の札がそろわない')
    await tap('絵巻物をひらく')
    await tap('あさの絵巻')
    await see(/青の絵巻.*1 \/ 20首/)
    await tap('次の歌')
    await tap('前の歌')
    await tap('あそび一覧')
    await tap('うたちゃんの先生')
    await tap('あさを教える')
    await button('ヒント').waitFor()
    for (const [width, height] of [
      [320, 568],
      [568, 320],
      [768, 1024],
      [1280, 800],
      [390, 844],
    ]) {
      await tab.setViewportSize({ width, height })
      const fits = await tab.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          Array.from(document.querySelectorAll('button[data-color]')).every(
            (b) => b.offsetWidth >= 54 && b.offsetHeight >= 100,
          ),
      )
      if (!fits) throw Error(`${width}pxで札が収まりません`)
    }
    await tap(answers[0])
    await tap('うたちゃんの番')
    await back('先生にもどる')
    await tap('日本全国の旅')
    await tap('吉野へ')
    await tap(answers[0])
    await see('旅の印をもらったよ！')
    await back('旅にもどる')
    await tap('一音でも早く')
    await tap('はじめる')
    await tab.getByRole('heading', { name: /^あさ/ }).waitFor()
    await tap('ストップ')
    await tap('続きから聞く')
    await tap('ストップ')
    await tap(answers[0])
    await see(/今回は.*音/)
    await back('戻る')
    await tap('決まり字！いまだ！')
    await tap('はじめる')
    const hold = await button('ここを押す').boundingBox()
    const target = await button(answers[0]).boundingBox()
    await tab.mouse.move(hold.x + hold.width / 2, hold.y + hold.height / 2)
    await tab.mouse.down()
    await tab.getByRole('heading', { name: /^あさ/ }).waitFor()
    await tab.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 })
    await tab.mouse.up()
    await see(/決まり字から .* 秒/)
    await back('戻る')
    await tap('かぞくで協力かるた')
    await tap('はじめる')
    for (let i = 0; i < 17; i++) {
      await tap('札をひらく')
      await tap(answers[i])
      await tap(i === 16 ? '結果を見る' : '次の歌へ')
    }
    await see(/家族のベスト.*17枚/)
    await tab.reload()
    await tap('あそぶ')
    await tap('うたちゃんの先生')
    await tap('あさを教える')
    await tap('うたちゃんにまかせる')
    await see('ひとりで取れたよ！')
    await back('先生にもどる')
    await tap('日本全国の旅')
    await see(/旅の思い出.*1 \/ 12か所/)
    if (!(await button('竜田川へ').isEnabled())) throw Error('次の旅先が開きません')
    await tap('対戦')
    await see('Lv.1')
    await tap('対戦をはじめる')
    await tap('暗記を終える')
    for (let i = 0; i < 17; i++) {
      await see('読み上げ中')
      await tap(answers[i])
      await tap(i === 16 ? '結果を見る' : '次の歌へ')
    }
    await tap('ホームに戻る')
    await tap('あそぶ')
    await tap('前の自分と対戦')
    await tab.getByRole('button', { name: /自己ベスト/ }).tap()
    await see('前の自分')
    await tap('暗記を終える')
    for (let i = 0; i < 17; i++) await tap(i === 16 ? '結果を見る' : '次の歌へ')
    await see(/新しく上の句で取れた札/)
    if (errors.length) throw Error(errors.join('\n'))
    return '七つの遊び、5画面、ドラッグ、協力17首、再読み込み、通常対戦と過去の自分の17首を確認'
  } catch (e) {
    throw Error(`${e.message} / ${await tab.locator('body').textContent()}`)
  } finally {
    await ctx.close()
  }
}
