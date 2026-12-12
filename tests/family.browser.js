async function _family(page) {
  const origin = 'http://localhost:8788'
  if (!page.url().startsWith(`${origin}/`)) throw Error('専用のローカル環境で実行してください。')
  const browser = page.context().browser()
  const sessions = []
  const first = 'まっちゃだいふくちゃん'
  const second = 'たんぽぽ'
  const button = (tab, name) => tab.getByRole('button', { name, exact: true })
  const click = (tab, name) => button(tab, name).click()
  const panel = async (tab) => {
    await click(tab, 'おうちの設定')
    await tab.getByRole('dialog').waitFor()
  }
  const closed = (tab) => tab.getByRole('dialog').waitFor({ state: 'hidden' })
  const synced = (tab) => tab.getByText('同期済み', { exact: true }).waitFor()
  const manage = (tab) => tab.getByText('保護者の管理', { exact: true }).click()
  async function device(name, width) {
    const ctx = await browser.newContext({
      storageState: `.playwright-cli/karuta-test-${name}.json`,
      viewport: { width, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
    sessions.push(ctx)
    const tab = await ctx.newPage()
    tab.setDefaultTimeout(5000)
    return tab
  }
  async function add(tab, name) {
    await tab.getByRole('textbox', { name: 'プロフィール名' }).fill(name)
    await click(tab, 'プロフィールを作る')
    await closed(tab)
  }
  async function remove(tab, phrase) {
    await manage(tab)
    await click(tab, phrase === '削除' ? 'プロフィールを削除' : phrase)
    await tab.getByRole('textbox', { name: '確認入力' }).fill(phrase)
    await click(tab, '削除を実行')
    await closed(tab)
  }
  try {
    const a = await device('one', 320)
    const b = await device('two', 820)
    const other = await device('other', 390)
    await a.goto(origin)
    await click(a, '練習')
    await click(a, '3枚だけ')
    await click(a, '練習をはじめる')
    await a.locator('button[data-color]').first().click()
    await click(a, '練習をやめる')
    await panel(a)
    await a.getByText(/ゲストの記録.*0試合・1問/).waitFor()
    await a.goto(`${origin}/?family`)
    await a.getByText(/この端末に0試合・1問/).waitFor()
    await click(a, 'ねこ')
    await add(a, first)
    await panel(a)
    await click(a, `${first}へ取り込む`)
    await click(a, '取り込む')
    await closed(a)
    await panel(a)
    await synced(a)
    if (await a.getByText('ゲストの記録', { exact: true }).count())
      throw Error('取り込み済みの記録が残っています。')
    await click(a, '閉じる')
    await a.context().setOffline(true)
    await click(a, 'レベルを上げる')
    await panel(a)
    await a.getByText('同期できません').waitFor()
    await a.context().setOffline(false)
    await synced(a)
    await a.getByText('プロフィールを追加').click()
    await add(a, second)
    await a.getByText('Lv.1', { exact: true }).waitFor()
    await panel(a)
    if (await a.getByRole('dialog').evaluate((el) => el.scrollWidth > el.clientWidth))
      throw Error('横方向にはみ出しています。')
    await manage(a)
    await click(a, 'ログアウト')
    await closed(a)
    await panel(a)
    await button(a, 'Googleでログイン').waitFor()
    await b.goto(`${origin}/?family`)
    await click(b, first)
    await b.getByText('Lv.2', { exact: true }).waitFor()
    await b.reload()
    await b.getByText('Lv.2', { exact: true }).waitFor()
    await other.goto(`${origin}/?family`)
    await other.getByRole('dialog').waitFor()
    if ((await button(other, first).count()) || (await button(other, second).count()))
      throw Error('別の家族が見えています。')
    await panel(b)
    await synced(b)
    await remove(b, '削除')
    await panel(b)
    if (await button(b, first).count()) throw Error('削除後のプロフィールが残っています。')
    await button(b, second).waitFor()
    await remove(b, 'アカウントを削除')
    await panel(b)
    await button(b, 'Googleでログイン').waitFor()
    await remove(other, 'アカウントを削除')
    return 'ゲストの引き継ぎ・切断と再送・家族の切り替え・別端末への同期・別世帯の分離・削除を確認しました。'
  } finally {
    for (const context of sessions) await context.close()
  }
}
