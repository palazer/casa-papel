import { expect, test, type Locator, type Page } from './test'

async function openDemo(page: Page, screen = 'Statement') {
  await page.goto('?demo=1')
  await page.getByRole('button', { name: 'Load the demo household' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Statement' })).toBeVisible()
  if (screen !== 'Statement') await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: screen }).click()
  await expect(page.getByRole('heading', { level: 1, name: screen })).toBeVisible()
}

const out = (page: Page) => page.getByRole('region', { name: 'Money out' })
const grip = (within: Page | Locator, name: string) => within.getByRole('button', { name: `Move ${name}`, exact: true })
/** The names of the lines directly under a line of the Statement, in the order on the page. */
const under = (page: Page, line: string) => page.locator(`li:has(> [data-line="${line}"]) > div > ul > li > [data-line]`)
const category = (page: Page, name: string) => out(page).locator('[data-line^="cat:"]').filter({ hasText: new RegExp(`^${name}`) })
const idOf = async (l: Locator) => (await l.getAttribute('data-line'))!
/** Names on their own, without tags and amounts. */
const names = async (lines: Locator) => (await lines.all()).reduce(async (done, l) => [...(await done), (await l.locator('button[data-reorder-hold]').innerText()).trim()], Promise.resolve([] as string[]))

/** Press on the grip, move, and stop over the target: at a share of its height from the top. */
async function dragOver(page: Page, from: Locator, to: Locator, share: number) {
  await from.scrollIntoViewIfNeeded()
  await from.hover({ force: true })
  await page.mouse.down()
  const start = (await from.boundingBox())!
  await page.mouse.move(start.x + 12, start.y + 14, { steps: 3 })
  const box = (await to.boundingBox())!
  await page.mouse.move(box.x + 80, box.y + box.height * share, { steps: 8 })
}
async function drag(page: Page, from: Locator, to: Locator, share: number) {
  await dragOver(page, from, to, share)
  await expect(page.getByTestId('drop-line').or(page.getByTestId('drop-heading'))).toBeVisible()
  await page.mouse.up()
  await expect(page.getByTestId('dragged')).toHaveCount(0)
}

test.describe('lines put in order by dragging', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a row on the Statement: inside its category, onto a folded one, among the rows of an open one, and back with Undo', async ({ page }) => {
    await openDemo(page)
    const month = await page.getByTestId('total-out').innerText()
    const living = category(page, 'Living')
    const housing = category(page, 'Housing')
    await living.getByRole('button', { name: 'Living', exact: true }).click()
    const inLiving = under(page, await idOf(living))
    const inHousing = under(page, await idOf(housing))
    await expect.poll(() => names(inLiving)).toEqual(['Groceries', 'Health'])

    // the grip is there while its line is pointed at, and nothing on the page moves while the line is dragged
    await expect(grip(page, 'Groceries')).toHaveCSS('opacity', '0')
    await inLiving.first().hover()
    await expect(grip(page, 'Groceries')).toHaveCSS('opacity', '1')
    await dragOver(page, grip(page, 'Groceries'), inLiving.nth(1), 0.8)
    await expect(page.getByTestId('dragged')).toHaveText('Groceries')
    await expect(page.getByTestId('drop-line')).toBeVisible()
    await expect.poll(() => names(inLiving)).toEqual(['Groceries', 'Health'])
    await page.screenshot({ path: 'e2e/output/reorder-drag.png' })
    // Escape leaves everything as it was
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('dragged')).toHaveCount(0)
    await page.mouse.up()
    await expect.poll(() => names(inLiving)).toEqual(['Groceries', 'Health'])

    await drag(page, grip(page, 'Groceries'), inLiving.nth(1), 0.8)
    await expect.poll(() => names(inLiving)).toEqual(['Health', 'Groceries'])
    // where it stands already there is nothing to mark, and a drop does nothing
    await dragOver(page, grip(page, 'Groceries'), inLiving.nth(0), 0.8)
    await expect(page.getByTestId('drop-line')).toHaveCount(0)
    await page.mouse.up()
    await expect.poll(() => names(inLiving)).toEqual(['Health', 'Groceries'])

    // onto a folded category: at its end, and the page opens it, shows the row and says where it went
    await expect(housing.getByRole('button', { name: 'Housing', exact: true })).toHaveAttribute('aria-expanded', 'false')
    await dragOver(page, grip(page, 'Groceries'), housing, 0.5)
    await expect(page.getByTestId('drop-heading')).toBeVisible()
    await page.screenshot({ path: 'e2e/output/reorder-heading.png' })
    await page.mouse.up()
    await expect.poll(() => names(inHousing)).toEqual(['The flat – Rent', 'The flat – Utilities', 'Groceries'])
    await expect.poll(() => names(inLiving)).toEqual(['Health'])
    const said = page.getByRole('status').filter({ hasText: '"Groceries" moved to "Housing".' })
    await expect(said).toBeVisible()
    // no figure of the month is touched
    await expect(page.getByTestId('total-out')).toHaveText(month.replace(/\s*\n\s*/g, ''))
    await said.getByRole('button', { name: 'Undo' }).click()
    await expect.poll(() => names(inLiving)).toEqual(['Health', 'Groceries'])

    // among the rows of another open category: exactly there; on its heading: first
    await drag(page, grip(page, 'Groceries'), inHousing.nth(0), 0.8)
    await expect.poll(() => names(inHousing)).toEqual(['The flat – Rent', 'Groceries', 'The flat – Utilities'])
    await drag(page, grip(page, 'Health'), housing, 0.5)
    await expect.poll(() => names(inHousing)).toEqual(['Health', 'The flat – Rent', 'Groceries', 'The flat – Utilities'])
    // an empty category takes a row in too
    await drag(page, grip(page, 'Health'), living, 0.5)
    await expect.poll(() => names(inLiving)).toEqual(['Health'])

    // the order is the household's
    await page.reload()
    await housing.getByRole('button', { name: 'Housing', exact: true }).click()
    await expect.poll(() => names(inHousing)).toEqual(['The flat – Rent', 'Groceries', 'The flat – Utilities'])
  })

  test('a line lands only among its own: a row not among income, an account not under another heading', async ({ page }) => {
    await openDemo(page)
    const left = under(page, 'set-aside')
    const before = await names(left)
    expect(before.slice(0, 3)).toEqual(['Sam – Pocket', 'Alex – Pocket', 'To savings'])
    // pocket money and what is set aside mix freely, and the total stays
    const sum = await page.locator('[data-line="set-aside"]').innerText()
    await drag(page, grip(page, 'To investments'), left.nth(0), 0.2)
    await expect.poll(() => names(left)).toEqual(['To investments', 'Sam – Pocket', 'Alex – Pocket', 'To savings', 'To Travel', 'To Clothing'])
    expect(await page.locator('[data-line="set-aside"]').innerText()).toBe(sum)
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect.poll(() => names(left)).toEqual(before)
    await drag(page, grip(page, 'To Travel'), left.nth(2), 0.2)
    await expect.poll(() => names(left)).toEqual(['Sam – Pocket', 'Alex – Pocket', 'To Travel', 'To savings', 'To investments', 'To Clothing'])
    await dragOver(page, grip(page, 'Sam – Salary'), left.nth(2), 0.5)
    await expect(page.getByTestId('drop-line').or(page.getByTestId('drop-heading'))).toHaveCount(0)
    await page.mouse.up()
    await expect.poll(() => names(left)).toEqual(['Sam – Pocket', 'Alex – Pocket', 'To Travel', 'To savings', 'To investments', 'To Clothing'])
    // what the app works out, and what stands for no row or account, has no grip
    for (const line of ['main', 'expenses', 'net-worth']) await expect(page.locator(`[data-line="${line}"] [data-reorder-grip]`)).toHaveCount(0)
  })

  test('a category with its rows, a virtual account and an account', async ({ page }) => {
    await openDemo(page)
    const categories = under(page, 'expenses')
    await expect.poll(() => names(categories)).toEqual(['Housing', 'Living', 'Transport', 'Family & pets', 'Fun', 'Personal'])
    await category(page, 'Living').getByRole('button', { name: 'Living', exact: true }).click()
    await drag(page, grip(page, 'Fun'), category(page, 'Housing'), 0.2)
    await expect.poll(() => names(categories)).toEqual(['Fun', 'Housing', 'Living', 'Transport', 'Family & pets', 'Personal'])
    await drag(page, grip(page, 'Living'), category(page, 'Personal'), 0.8)
    await expect.poll(() => names(categories)).toEqual(['Fun', 'Housing', 'Transport', 'Family & pets', 'Personal', 'Living'])
    await expect(under(page, await idOf(category(page, 'Living')))).toHaveCount(2)

    const pools = page.locator('[data-line^="pool:"]')
    await expect.poll(() => names(pools)).toEqual(['Travel', 'Clothing'])
    await drag(page, grip(page, 'Clothing'), pools.nth(0), 0.2)
    await expect.poll(() => names(pools)).toEqual(['Clothing', 'Travel'])

    // a second savings account, put before the first
    const assets = page.getByRole('region', { name: 'Assets' })
    await assets.getByRole('button', { name: 'Add account' }).click()
    const dlg = page.getByRole('dialog')
    await dlg.getByLabel('Name', { exact: true }).fill('Rainy day')
    await dlg.getByLabel('Type').selectOption('savings')
    await dlg.getByRole('button', { name: 'Save' }).click()
    // a new savings account asks how much goes to it; not now
    await expect(dlg.getByRole('heading', { name: 'How much goes to Rainy day?' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dlg).toHaveCount(0)
    const savings = under(page, 'savings-accounts')
    await expect.poll(() => names(savings)).toEqual(['Savings', 'Rainy day'])
    await drag(page, grip(page, 'Rainy day'), savings.nth(0), 0.2)
    await expect.poll(() => names(savings)).toEqual(['Rainy day', 'Savings'])
  })

  test('the arrow keys move a line inside its group, the focus stays on the grip, and the new place is read out', async ({ page }) => {
    await openDemo(page)
    const income = under(page, 'income')
    await expect.poll(() => names(income)).toEqual(['Sam – Salary', 'Alex – Salary', 'Robin – Child benefit', 'Other income'])
    await grip(page, 'Sam – Salary').focus()
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => names(income)).toEqual(['Alex – Salary', 'Sam – Salary', 'Robin – Child benefit', 'Other income'])
    await expect(page.getByTestId('reorder-said')).toHaveText('Sam – Salary, 2 of 4')
    await expect(grip(page, 'Sam – Salary')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => names(income)).toEqual(['Alex – Salary', 'Robin – Child benefit', 'Sam – Salary', 'Other income'])
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await expect.poll(() => names(income)).toEqual(['Sam – Salary', 'Alex – Salary', 'Robin – Child benefit', 'Other income'])
    await expect(grip(page, 'Sam – Salary')).toBeFocused()
    // at the end of its group it stays
    await page.keyboard.press('ArrowUp')
    await expect(page.getByTestId('reorder-said')).toHaveText('Sam – Salary, 1 of 4')
    await expect.poll(() => names(income)).toEqual(['Sam – Salary', 'Alex – Salary', 'Robin – Child benefit', 'Other income'])
    // a press on the line still opens its dialog
    await income.first().getByRole('button', { name: /^Sam – Salary: / }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
  })

  test('the page scrolls while a line is held near its edge, and what the pointer is over then counts', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 560 })
    await openDemo(page)
    const categories = under(page, 'expenses')
    await grip(page, 'Housing').scrollIntoViewIfNeeded()
    await page.evaluate(() => window.scrollTo(0, 0))
    const from = (await grip(page, 'Housing').boundingBox())!
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(from.x + 40, from.y + 60, { steps: 4 })
    await page.mouse.move(from.x + 40, 545, { steps: 8 })
    // the pointer stands still from here on
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(40)
    const last = (await categories.last().boundingBox())!
    await page.mouse.move(from.x + 40, last.y + last.height - 4, { steps: 4 })
    await expect(page.getByTestId('drop-line')).toBeVisible()
    await page.mouse.up()
    await expect.poll(async () => (await names(categories)).at(-1)).toBe('Housing')
  })

  test('the Grid: a row inside its category and into another; Household: a category', async ({ page }) => {
    await openDemo(page, 'Grid')
    const rows = page.locator('tr[data-reorder-block]')
    const order = async () => (await rows.locator('[data-reorder-grip]').all()).reduce(async (done, g) => [...(await done), (await g.getAttribute('aria-label'))!.replace('Move ', '')], Promise.resolve([] as string[]))
    const row = (name: string) => rows.filter({ has: page.getByRole('button', { name: `Move ${name}`, exact: true }) })
    const near = async (a: string, b: string) => { const all = await order(); return all.indexOf(b) - all.indexOf(a) }
    await expect.poll(() => near('Groceries', 'Health')).toBe(1)
    await dragOver(page, grip(page, 'Groceries'), row('Health'), 0.8)
    await expect(page.getByTestId('drop-line')).toBeVisible()
    await page.screenshot({ path: 'e2e/output/reorder-grid.png' })
    await page.mouse.up()
    await expect.poll(() => near('Health', 'Groceries')).toBe(1)
    await drag(page, grip(page, 'Groceries'), row('The flat – Rent'), 0.2)
    await expect.poll(() => near('Groceries', 'The flat – Rent')).toBe(1)
    await expect(page.getByRole('status').filter({ hasText: '"Groceries" moved to "Housing".' })).toBeVisible()

    await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Household' }).click()
    const expenses = page.getByRole('region', { name: 'Expenses categories' })
    const fields = expenses.locator('li input')
    const values = async () => (await fields.all()).reduce(async (done, f) => [...(await done), await f.inputValue()], Promise.resolve([] as string[]))
    await expect.poll(values).toEqual(['Housing', 'Living', 'Transport', 'Family & pets', 'Fun', 'Personal'])
    await drag(page, grip(expenses, 'Personal'), expenses.locator('li').nth(1), 0.2)
    await expect.poll(values).toEqual(['Housing', 'Personal', 'Living', 'Transport', 'Family & pets', 'Fun'])
    await expenses.scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'e2e/output/reorder-categories.png' })
    await grip(expenses, 'Personal').focus()
    await page.keyboard.press('ArrowUp')
    await expect.poll(values).toEqual(['Personal', 'Housing', 'Living', 'Transport', 'Family & pets', 'Fun'])
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  /** A finger, as the browser itself gets it: `page.touchscreen` only taps. */
  async function finger(page: Page) {
    const cdp = await page.context().newCDPSession(page)
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] })
    return {
      down: (x: number, y: number) => send('touchStart', { x, y }),
      move: async (from: { x: number; y: number }, to: { x: number; y: number }, steps = 8) => {
        for (let i = 1; i <= steps; i++) {
          await send('touchMove', { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps })
          await page.waitForTimeout(16)
        }
      },
      up: () => send('touchEnd'),
    }
  }
  const middle = async (l: Locator) => { const b = (await l.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }

  test('a line that is held is dragged, a tick keeps its press, and a swipe scrolls', async ({ page }) => {
    await openDemo(page)
    const f = await finger(page)
    const income = under(page, 'income')
    await income.first().scrollIntoViewIfNeeded()
    const start = await middle(income.nth(0).locator('button[data-reorder-hold]'))
    const target = await middle(income.nth(2))

    // held, then dragged
    await f.down(start.x, start.y)
    await page.waitForTimeout(400)
    await expect(page.getByTestId('dragged')).toHaveText('Sam – Salary')
    await f.move(start, { x: start.x, y: target.y + 12 })
    await expect(page.getByTestId('drop-line')).toBeVisible()
    await page.screenshot({ path: 'e2e/output/reorder-phone.png' })
    await f.up()
    await expect.poll(() => names(income)).toEqual(['Alex – Salary', 'Robin – Child benefit', 'Sam – Salary', 'Other income'])
    await page.waitForTimeout(400)
    await expect(page.getByRole('dialog')).toHaveCount(0)

    // a tick keeps its press, however long the finger stays on it
    const tick = income.nth(0).getByRole('checkbox').or(income.nth(0).locator('button').first())
    const on = await middle(tick.first())
    await f.down(on.x, on.y)
    await page.waitForTimeout(350)
    await expect(page.getByTestId('dragged')).toHaveCount(0)
    await f.up()
    await expect(page.getByTestId('progress')).toContainText('1 of 22 done')

    // a swipe over the same lines scrolls the page and moves nothing
    const y = await page.evaluate(() => window.scrollY)
    const from = await middle(income.nth(2).locator('button[data-reorder-hold]'))
    await f.down(from.x, from.y)
    await f.move(from, { x: from.x, y: from.y - 200 })
    await f.up()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(y + 60)
    await expect(page.getByTestId('dragged')).toHaveCount(0)
    await expect.poll(() => names(income)).toEqual(['Alex – Salary', 'Robin – Child benefit', 'Sam – Salary', 'Other income'])
  })

  // on its own, on a page that stands still: a touch that stops a page still gliding from a swipe is no press in any browser
  test('a slow tap, long enough to pick the line up, still opens the dialog when it went nowhere', async ({ page }) => {
    await openDemo(page)
    const f = await finger(page)
    const at = await middle(under(page, 'income').nth(0).locator('button[data-reorder-hold]'))
    await f.down(at.x, at.y)
    await expect(page.getByTestId('dragged')).toBeVisible()
    await f.up()
    await expect(page.getByRole('dialog')).toBeVisible()
  })

  test('the Grid: a row is held by its name, and the table still scrolls sideways', async ({ page }) => {
    await page.goto('?demo=1&screen=grid')
    await page.getByRole('button', { name: 'Load the demo household' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Grid' })).toBeVisible()
    const f = await finger(page)
    const row = (name: string) => page.locator('tr[data-reorder-block]').filter({ has: page.getByRole('button', { name: `Move ${name}`, exact: true }) })
    const start = await middle(row('Sam – Salary').getByText('Sam – Salary', { exact: true }))
    const to = (await row('Alex – Salary').boundingBox())!
    await f.down(start.x, start.y)
    await page.waitForTimeout(400)
    await f.move(start, { x: start.x, y: to.y + to.height - 4 })
    await expect(page.getByTestId('drop-line')).toBeVisible()
    await page.screenshot({ path: 'e2e/output/reorder-grid-phone.png' })
    await f.up()
    await expect.poll(async () => (await row('Sam – Salary').boundingBox())!.y > (await row('Alex – Salary').boundingBox())!.y).toBe(true)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // a swipe that starts on a name scrolls the table, and moves no row
    const box = page.locator('[data-reorder-frame]')
    const name = await middle(row('Alex – Salary').getByText('Alex – Salary', { exact: true }))
    await f.down(name.x + 40, name.y)
    await f.move({ x: name.x + 40, y: name.y }, { x: name.x - 90, y: name.y })
    await f.up()
    await expect.poll(() => box.evaluate((el) => el.scrollLeft)).toBeGreaterThan(40)
    await expect(page.getByTestId('dragged')).toHaveCount(0)
  })

  test('Household: a category is dragged by its grip at once', async ({ page }) => {
    await page.goto('?demo=1&screen=household')
    await page.getByRole('button', { name: 'Load the demo household' }).click()
    const expenses = page.getByRole('region', { name: 'Expenses categories' })
    await grip(expenses, 'Living').scrollIntoViewIfNeeded()
    const f = await finger(page)
    const from = await middle(grip(expenses, 'Living'))
    const first = (await expenses.locator('li').first().boundingBox())!
    await f.down(from.x, from.y)
    await f.move(from, { x: from.x + 20, y: first.y + 5 })
    await expect(page.getByTestId('drop-line')).toBeVisible()
    await f.up()
    await expect(expenses.locator('li input').first()).toHaveValue('Living')
  })
})
