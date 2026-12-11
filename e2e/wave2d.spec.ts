import { expect, saveAnyway, stepMonth, test, type Page } from './test'

// service workers are blocked so page.route can stand in for the rate service
test.use({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block' })

async function loadDemo(page: Page) {
  await page.goto('?demo=1&screen=grid')
  await page.getByRole('button', { name: 'Load the demo household' }).click()
  await expect(page.getByRole('button', { name: /^The flat – Rent Nov 2026/ })).toBeVisible()
}

test('the welcome screen offers three ways to start, none before the others, and the first setup screen can go back to it', async ({ page }) => {
  await page.goto('/')
  for (const name of ['Start on this device', 'Sign in', 'I have an invite', 'Look at the demo first', 'Import a file']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
  }
  await expect(page.getByText('Welcome to Casa Papel')).toBeVisible()
  await expect(page.getByText('How do you want to start?')).toBeVisible()
  // three cards named after the person's situation, each with its own button, all of one weight and one size
  const ways = page.getByTestId('ways-in').getByRole('listitem')
  await expect(ways.getByRole('heading')).toHaveText(['Someone invited me', 'We already use Casa Papel', 'Only on this device'])
  await expect(ways.getByRole('button')).toHaveText(['I have an invite', 'Sign in', 'Start on this device'])
  const looks = await ways.getByRole('button').evaluateAll((buttons) => buttons.map((b) => getComputedStyle(b).backgroundColor))
  expect(new Set(looks).size).toBe(1)
  const boxes = await ways.evaluateAll((cards) => cards.map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(r.top)] }))
  expect(new Set(boxes.map((b) => b.join('x'))).size).toBe(1)
  await page.screenshot({ path: 'e2e/output/welcome.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  // on a phone they stand one under the other
  const stacked = await ways.evaluateAll((cards) => cards.map((c) => Math.round(c.getBoundingClientRect().left)))
  expect(new Set(stacked).size).toBe(1)
  await page.screenshot({ path: 'e2e/output/welcome-phone.png', fullPage: true })
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.getByRole('button', { name: 'Start on this device' }).click()
  await expect(page.getByLabel('Household name')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Back to start' }).click()
  await expect(page.getByRole('button', { name: 'Start on this device' })).toBeVisible()
  // the sandbox leads with the demo
  await page.goto('?demo=1')
  await expect(page.getByRole('button', { name: 'Load the demo household' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Leave the demo' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCount(0)
})

test('the plan ends in a December and "Add <year>" appends a calendar year on every screen', async ({ page }) => {
  await loadDemo(page)
  // the Grid is for the months ahead: it starts at the current month, the two before it are one button away
  await expect(page.getByText('Nov 2026 – Dec 2027')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Oct 2026/ })).toHaveCount(0)
  const earlier = page.getByRole('button', { name: 'Earlier months (2)' })
  await expect(earlier).toHaveAttribute('aria-pressed', 'false')
  await earlier.click()
  await expect(earlier).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText(/Sept? 2026 – Dec 2027/)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Sept? 2026, past/ })).toBeVisible()
  // it stays as it was left on this device, and goes back with a second press
  await page.reload()
  await expect(page.getByRole('button', { name: /^Sept? 2026, past/ })).toBeVisible()
  await earlier.click()
  await expect(page.getByText('Nov 2026 – Dec 2027')).toBeVisible()
  // a month's header opens that month on the Statement
  await page.getByRole('button', { name: 'Dec 2026', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Open in the Statement' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Statement' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'December 2026' })).toBeVisible()
  // coming back to the Statement later stays on that month
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Grid' }).click()
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Statement' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'December 2026' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Grid' }).click()
  // November: next year is already planned, so the button offers the year after
  await page.getByRole('button', { name: 'Add 2028' }).click()
  await expect(page.getByText(/– Dec 2028/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Dec 2028', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add 2029' })).toBeVisible()

  // the Statement shares the range: after the last month of its strip stands the same action
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Statement' }).click()
  const strip = page.getByRole('navigation', { name: 'Months' })
  await expect(strip.locator('[data-month]').last()).toHaveAttribute('data-month', '2028-12')
  await strip.getByRole('button', { name: 'Add 2029' }).click()
  await expect(strip.locator('[data-month]').last()).toHaveAttribute('data-month', '2029-12')
  await expect(strip.getByRole('button', { name: 'Add 2030' })).toBeVisible()
  // the month on screen (December, opened from the Grid) stays, and the arrows beside its name are gone: the strip is where the month is changed
  await expect(page.getByRole('heading', { level: 2, name: 'December 2026' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Next month' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(strip.locator('[data-month]').last()).toHaveAttribute('data-month', '2028-12')
})

test('a virtual account that was asked for more than it held stops at zero, in the expense hue, and says why', async ({ page }) => {
  await loadDemo(page)
  const travel = page.getByRole('row', { name: /^Virtual account · Travel/ })
  await expect(travel).toBeVisible()
  const short = travel.locator('td.text-expense').first()
  await expect(short).toHaveText('€0.00')
  await expect(short).toHaveAttribute('title', /^Short by €.* more came out of it than it held/)
  await expect(travel.getByText(/^-€/)).toHaveCount(0)
})

test('a row in another currency: the typed amount, the household value beneath, one rate per month', async ({ page }) => {
  // the rate service cannot be reached at first: the new currency has no rate until one is typed
  await page.route('https://api.frankfurter.dev/**', (r) => r.abort())
  await loadDemo(page)
  await page.getByRole('button', { name: 'Row menu for Other income' }).click()
  await page.getByRole('menuitem', { name: 'Currency…' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Amounts in this row are in', { exact: true }).selectOption('USD')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg).toBeHidden()
  await expect(page.getByRole('row', { name: /^Other income/ })).toContainText('USD')

  // no rate yet: the editor says so; a rate typed here applies to the whole month
  await page.getByRole('button', { name: /^Other income Nov 2026/ }).click()
  await page.getByRole('tab', { name: 'Single amount' }).click()
  await page.getByLabel('Amount in USD').fill('1000')
  const rate = page.getByTestId('rate-line')
  await expect(rate).toContainText('missing')
  await rate.getByRole('button', { name: "Change this month's rate…" }).click()
  await page.getByLabel('1 EUR =').fill('1.10')
  await rate.getByRole('button', { name: 'Save rate' }).click()
  await expect(rate).toContainText('manual')
  await expect(rate).toContainText('€909.09')
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByRole('button', { name: /^Other income Nov 2026: (US)?\$1,000\.00, about €/ })).toBeVisible()
  await page.screenshot({ path: 'e2e/output/foreign-row.png' })

  // the rates table shares the rate and reads it the way people say it
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Household' }).click()
  await expect(page.getByRole('columnheader', { name: '1 EUR in USD' })).toBeVisible()
  await expect(page.getByLabel('1 EUR in USD for Nov 2026')).toHaveValue('1.10')

  // back to the ECB: the manual rate goes and that month is fetched again
  await page.route('https://api.frankfurter.dev/**', (r) => r.fulfill({ json: { rates: { '2026-11-02': { USD: 1.08 } } } }))
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Grid' }).click()
  await page.getByRole('button', { name: /^Other income Nov 2026/ }).click()
  await page.getByTestId('rate-line').getByRole('button', { name: 'Use the ECB rate again' }).click()
  await expect(page.getByTestId('rate-line')).toContainText('ECB')
  await expect(page.getByTestId('rate-line')).toContainText('€925.93')
  await page.screenshot({ path: 'e2e/output/rate-line.png' })

  // tabbing through the rates table leaves an ECB month as it is
  await page.keyboard.press('Escape')
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Household' }).click()
  const nov = page.getByLabel('1 EUR in USD for Nov 2026')
  await expect(nov).toHaveValue('1.08')
  await nov.focus()
  await nov.press('Tab')
  await page.waitForTimeout(300)
  const novRow = page.getByRole('row', { name: /^Nov 2026/ })
  await expect(novRow.getByText('ECB', { exact: true })).toBeVisible()
  await expect(novRow.getByText('manual', { exact: true })).toHaveCount(0)
})

test('months to come: a currency follows its trend, holds its last rate, or moves by a change of your own', async ({ page }) => {
  // a year of official rates behind November 2026: 1% up every month, to 1.20
  const rates: Record<string, { USD: number }> = {}
  for (let back = 0; back <= 12; back++) rates[new Date(Date.UTC(2026, 10 - back, 2)).toISOString().slice(0, 10)] = { USD: 1.2 / Math.pow(1.01, back) }
  await page.route('https://api.frankfurter.dev/**', (r) => r.fulfill({ json: { rates } }))
  await loadDemo(page)
  await page.getByRole('button', { name: 'Row menu for Other income' }).click()
  await page.getByRole('menuitem', { name: 'Currency…' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Amounts in this row are in', { exact: true }).selectOption('USD')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg).toBeHidden()

  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Household' }).click()
  await expect(page.getByLabel('1 EUR in USD for Nov 2026')).toHaveValue('1.20')
  const usd = page.getByTestId('forecast-USD')
  const choice = usd.getByLabel('Months to come for USD')
  const december = page.getByLabel('1 EUR in USD for Dec 2026')
  const january = page.getByLabel('1 EUR in USD for Jan 2027')

  // nothing chosen: the trend of the last twelve months, each further month 80% of the step before
  await expect(choice).toHaveValue('trend')
  await expect(usd).toContainText('+1.00% a month on average over the last 12 months; the change fades out.')
  await expect(december).toHaveAttribute('placeholder', '1.212')
  await expect(january).toHaveAttribute('placeholder', '1.2217')
  await expect(page.getByRole('row', { name: /^Dec 2026/ }).getByText('forecast', { exact: true })).toBeVisible()
  await usd.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'e2e/output/months-to-come.png' })

  await choice.selectOption('hold')
  await expect(usd).toContainText('Every month to come uses the last official rate.')
  await expect(december).toHaveAttribute('placeholder', '1.20')
  await expect(january).toHaveAttribute('placeholder', '1.20')

  // a change of your own is saved with its number, and moves every month by that
  await choice.selectOption('own')
  await expect(december).toHaveAttribute('placeholder', '1.20')
  const own = usd.getByLabel('Change per month for USD in %')
  await own.fill('2')
  await own.press('Enter')
  await expect(december).toHaveAttribute('placeholder', '1.224')
  await expect(january).toHaveAttribute('placeholder', '1.2485')
  await expect(choice).toHaveValue('own')
  await expect(own).toHaveValue('2')

  // a rate typed for a month to come is used as it is, and the forecast goes on from it
  await december.fill('1.30')
  await december.press('Tab')
  await expect(page.getByRole('row', { name: /^Dec 2026/ }).getByText('manual', { exact: true })).toBeVisible()
  await expect(january).toHaveAttribute('placeholder', '1.326')

  await choice.selectOption('trend')
  await expect(usd.getByLabel('Change per month for USD in %')).toHaveCount(0)
  // January is the second month after the last official rate: its step is 80% of the trend
  await expect(january).toHaveAttribute('placeholder', '1.3104')

  // an emptied field takes the official rate back. A month to come has none: it is a forecast again
  await december.fill('')
  await december.press('Tab')
  await expect(page.getByRole('row', { name: /^Dec 2026/ }).getByText('forecast', { exact: true })).toBeVisible()
  await expect(december).toHaveAttribute('placeholder', '1.212')
  // an official rate has nothing to give way to: emptied, the field shows it again
  const november = page.getByLabel('1 EUR in USD for Nov 2026')
  await november.fill('')
  await november.press('Tab')
  await expect(november).toHaveValue('1.20')
  await expect(page.getByRole('row', { name: /^Nov 2026/ }).getByText('ECB', { exact: true })).toBeVisible()
  // a rate typed for a month that is over, emptied: the official one is fetched in its place
  const october = page.getByLabel('1 EUR in USD for Oct 2026')
  await october.fill('1.50')
  await october.press('Tab')
  await expect(page.getByRole('row', { name: /^Oct 2026/ }).getByText('manual', { exact: true })).toBeVisible()
  await october.fill('')
  await october.press('Tab')
  await expect(page.getByRole('row', { name: /^Oct 2026/ }).getByText('ECB', { exact: true })).toBeVisible()
  await expect(october).toHaveValue('1.1881')
})

test('the Statement shows the month\'s rate as a chip in its toolbar: pressed, it takes a rate of one\'s own and gives the ECB\'s back', async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (r) => r.fulfill({ json: { rates: { '2026-10-01': { USD: 1.1 }, '2026-11-02': { USD: 1.25 } } } }))
  await loadDemo(page)
  const nav = page.getByRole('navigation', { name: 'Screens' })
  const rates = page.getByTestId('month-rates')
  const chip = rates.getByTestId('rate-chip')
  const pop = page.getByTestId('rate-popover')
  // a household with one currency has no rate to show
  await nav.getByRole('link', { name: 'Statement' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Statement' })).toBeVisible()
  await expect(rates).toHaveCount(0)

  // a row in dollars: the month's rate is one chip in the toolbar, the rate and nothing else, grey for the ECB's
  await nav.getByRole('link', { name: 'Grid' }).click()
  await page.getByRole('button', { name: 'Row menu for Other income' }).click()
  await page.getByRole('menuitem', { name: 'Currency…' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Amounts in this row are in', { exact: true }).selectOption('USD')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg).toBeHidden()
  await nav.getByRole('link', { name: 'Statement' }).click()
  await expect(chip).toHaveCount(1)
  await expect(chip).toHaveText('1 EUR = 1.25 USD')
  await expect(chip).toHaveAttribute('data-source', 'ECB')
  // it stands in the month's line, after the count of the month and "Balances…"
  await expect(page.locator('header').getByTestId('rate-chip')).toBeVisible()
  const chipBox = (await chip.boundingBox())!
  const balances = (await page.getByRole('button', { name: 'Balances…' }).boundingBox())!
  const progress = (await page.getByTestId('progress').boundingBox())!
  expect(progress.x).toBeLessThan(balances.x)
  expect(balances.x + balances.width).toBeLessThanOrEqual(chipBox.x)
  expect(Math.abs(chipBox.y + chipBox.height / 2 - (balances.y + balances.height / 2))).toBeLessThan(6)
  await expect(page.getByTestId('rate-line')).toHaveCount(0)
  const other = page.getByRole('region', { name: 'Money in' }).locator('[data-line]').filter({ hasText: 'Other income' }).first()
  await expect(other).toContainText('€120.00')

  // pressed, it says where the rate is from and takes a rate of one's own: every dollar amount of the month follows
  await chip.click()
  await expect(pop).toContainText('USD in November 2026')
  await expect(pop).toContainText('The European Central Bank\'s latest rate, of 2 Nov 2026. It moves until the month is over.')
  await expect(pop.getByRole('button', { name: 'Use the ECB rate again' })).toHaveCount(0)
  await expect(pop.getByLabel('1 EUR =')).toHaveValue('1.25')
  await pop.getByLabel('1 EUR =').fill('0')
  await pop.getByRole('button', { name: 'Save rate' }).click()
  await expect(pop.getByRole('alert')).toHaveText('A rate must be a positive number.')
  await pop.getByLabel('1 EUR =').fill('1.50')
  await pop.getByLabel('1 EUR =').press('Enter')
  await expect(pop).toBeHidden()
  await expect(chip).toHaveText('1 EUR = 1.50 USD')
  await expect(chip).toHaveAttribute('data-source', 'manual')
  await expect(other).toContainText('€100.00')
  await page.screenshot({ path: 'e2e/output/statement-rate.png' })

  // the month before keeps its own rate; a month that is over takes a rate of its own like any other
  await stepMonth(page, -1)
  await expect(page.getByRole('heading', { level: 2, name: 'October 2026' })).toBeVisible()
  await expect(chip).toHaveText('1 EUR = 1.10 USD')
  await stepMonth(page, -1)
  await expect(page.getByRole('heading', { level: 2, name: 'September 2026' })).toBeVisible()
  await expect(page.getByText('past', { exact: true })).toBeVisible()
  await expect(chip).toHaveText('1 EUR = 1.10 USD')
  await chip.click()
  await expect(pop.getByRole('textbox')).toHaveValue('1.10')
  await expect(pop.getByRole('button', { name: 'Save rate' })).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(pop).toBeHidden()

  // and back to the ECB's, offered once the rate is one's own
  await stepMonth(page, 1)
  await stepMonth(page, 1)
  await expect(page.getByRole('heading', { level: 2, name: 'November 2026' })).toBeVisible()
  await page.route('https://api.frankfurter.dev/**', (r) => r.fulfill({ json: { rates: { '2026-11-02': { USD: 1.25 } } } }))
  await chip.click()
  await expect(pop).toContainText('Your own rate for this month.')
  await page.screenshot({ path: 'e2e/output/statement-rate-open.png' })
  await pop.getByRole('button', { name: 'Use the ECB rate again' }).click()
  await expect(pop).toBeHidden()
  await expect(chip).toHaveText('1 EUR = 1.25 USD')
  await expect(chip).toHaveAttribute('data-source', 'ECB')
  await expect(other).toContainText('€120.00')
})

test('a row\'s currency is chosen in its dialog, beside the amount: a new income in dollars', async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (r) => r.fulfill({ json: { rates: { '2026-10-01': { USD: 1.1 }, '2026-11-02': { USD: 1.25 } } } }))
  await loadDemo(page)
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Statement' }).click()
  const moneyIn = page.getByRole('region', { name: 'Money in' })
  const dlg = page.getByRole('dialog')

  // a new row opens its dialog; the currency stands beside the amount, on the household's own
  await moneyIn.getByRole('button', { name: 'Add income row' }).click()
  await moneyIn.getByLabel('New income row name').fill('Freelance')
  await moneyIn.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(dlg.getByRole('heading', { name: /Freelance/ })).toBeVisible()
  const currency = dlg.getByLabel('Currency of Freelance')
  await expect(currency).toHaveValue('EUR')
  await expect(dlg.getByTestId('rate-line')).toHaveCount(0)
  await expect(dlg.getByTestId('currency-note')).toHaveCount(0)

  // dollars: the label follows, the rate is fetched there and then, and the line says what the amount is worth
  await currency.selectOption('USD')
  await dlg.getByLabel('Amount in USD').fill('1000')
  await expect(dlg.getByTestId('currency-note')).toHaveText('Every month of this row is in USD once saved; numbers already typed keep their digits.')
  await expect(dlg.getByTestId('rate-line')).toContainText('€800.00')
  await expect(dlg.getByTestId('rate-line')).toContainText('1 EUR = 1.25 USD')
  await dlg.screenshot({ path: 'e2e/output/cell-currency.png' })
  await dlg.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dlg).toBeHidden()

  // the Statement counts it in euros and names the currency on the line; the month's rate shows under the toolbar
  const line = moneyIn.locator('[data-line]').filter({ hasText: 'Freelance' }).first()
  await expect(line).toContainText('USD')
  await expect(line).toContainText('€800.00')
  await expect(page.getByTestId('month-rates')).toContainText('1 EUR = 1.25 USD')

  // one step: one undo takes the amount and the currency back together
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(line).not.toContainText('USD')
  await expect(page.getByTestId('month-rates')).toHaveCount(0)
  await page.getByRole('button', { name: 'Redo' }).click()
  await expect(line).toContainText('€800.00')

  // itemized: the same choice stands above the items, and goes back to the household's own
  await line.getByRole('button', { name: /^Freelance:/ }).click()
  await dlg.getByRole('tab', { name: 'Itemized' }).click()
  await expect(dlg.getByLabel('Currency of Freelance')).toHaveValue('USD')
  await dlg.getByLabel('Currency of Freelance').selectOption('EUR')
  await expect(dlg.getByTestId('rate-line')).toHaveCount(0)
  // the amount typed before is the first item: its digits stayed while the currency changed
  await expect(dlg.getByLabel('Item amount')).toHaveValue('1000')
  await dlg.getByLabel('Item label').fill('Workshop')
  await dlg.getByLabel('Item amount').fill('300')
  await dlg.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dlg).toBeHidden()
  await expect(line).not.toContainText('USD')
  await expect(line).toContainText('€300.00')

  // a row the app works out has no amount to type, and no currency to choose
  await page.getByRole('region', { name: 'Money out' }).getByRole('button', { name: /^To savings:/ }).click()
  await expect(dlg).toBeVisible()
  await expect(dlg.getByLabel(/^Currency of/)).toHaveCount(0)
})

test('a currency that comes into use gets its rates by itself', async ({ page }) => {
  const asked: string[] = []
  await page.route('https://api.frankfurter.dev/**', (r) => {
    asked.push(r.request().url())
    return r.fulfill({ json: { rates: { '2026-10-01': { USD: 1.1 }, '2026-11-02': { USD: 1.25 } } } })
  })
  await loadDemo(page)
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Household' }).click()
  await page.getByRole('button', { name: 'Add account' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Name', { exact: true }).fill('Broker')
  await dlg.getByLabel('Type').selectOption('investment')
  await dlg.getByRole('button', { name: /^More options/ }).click()
  await dlg.getByLabel('Currency').selectOption('USD')
  await dlg.getByLabel(/^Holds at the start of/).fill('10000')
  await dlg.getByLabel('Growth per year (%)').fill('0')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg).toBeHidden()
  // nobody pressed "Fetch ECB rates": the rates are there, and the account is worth its amount in euros
  await expect(page.getByLabel('1 EUR in USD for Nov 2026')).toHaveValue('1.25')
  await expect(page.getByRole('row', { name: /^Nov 2026/ }).getByText('ECB', { exact: true })).toBeVisible()
  expect(asked).toHaveLength(1)
  expect(asked[0]).toContain('base=EUR&symbols=USD')
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Statement' }).click()
  await expect(page.getByText(/No USD→EUR rate/)).toHaveCount(0)
  const broker = page.getByRole('region', { name: 'Assets' }).locator('[data-line^="acc:"]').filter({ hasText: 'Broker' })
  await expect(broker).toContainText('€8,000.00')

  // opened again on the same day, the app asks nothing more: the device remembers that the day's rates are in
  await page.reload()
  await expect(broker).toContainText('€8,000.00')
  await page.waitForTimeout(600)
  expect(asked).toHaveLength(1)
  // the next day it asks once more (here: the device has forgotten that it asked)
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.startsWith('casa.ratesAsked.')) localStorage.removeItem(key) })
  await page.reload()
  await expect(broker).toContainText('€8,000.00')
  await expect.poll(() => asked.length).toBe(2)
  await page.waitForTimeout(600)
  expect(asked).toHaveLength(2)
})

test('a third currency is refused where it is picked: the dialog says which two the amount accepts', async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (r) => r.fulfill({ json: { rates: { '2026-11-02': { USD: 1.1, GBP: 0.8 } } } }))
  await loadDemo(page)
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Household' }).click()
  await page.getByRole('button', { name: 'Add account' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Name', { exact: true }).fill('Dollar savings')
  await dlg.getByLabel('Type').selectOption('savings')
  await dlg.getByRole('button', { name: /^More options/ }).click()
  await dlg.getByLabel('Currency').selectOption('USD')
  await dlg.getByLabel(/^Holds at the start of/).fill('1100')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg).toBeHidden()

  // a new expense in pounds
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Statement' }).click()
  const moneyOut = page.getByRole('region', { name: 'Money out' })
  await moneyOut.getByRole('button', { name: 'Add expense row' }).click()
  await moneyOut.getByLabel('New expense row name').fill('London hotel')
  await moneyOut.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(dlg.getByRole('heading', { name: /London hotel/ })).toBeVisible()
  await dlg.getByLabel('Currency of London hotel').selectOption('GBP')
  await dlg.getByLabel('Amount in GBP').fill('80')
  const third = dlg.getByTestId('third-currency')
  const save = dlg.getByRole('button', { name: 'Save', exact: true })
  await expect(third).toHaveCount(0)

  // out of the dollar account it would be three: said at once, and Save waits
  await dlg.getByLabel('Comes out of', { exact: true }).selectOption({ label: 'Savings account: Dollar savings' })
  await expect(third).toHaveText('"London hotel" is in GBP, so it can come out of an account in GBP or in EUR. "Dollar savings" is in USD.')
  await expect(save).toBeDisabled()
  await dlg.screenshot({ path: 'e2e/output/third-currency.png' })
  // in euros it is two currencies, and is saved
  await dlg.getByLabel('Currency of London hotel').selectOption('EUR')
  await expect(third).toHaveCount(0)
  await expect(save).toBeEnabled()
  // back in pounds, from the month's income
  await dlg.getByLabel('Currency of London hotel').selectOption('GBP')
  await dlg.getByLabel('Comes out of', { exact: true }).selectOption({ label: "This month's income (row default)" })
  await expect(third).toHaveCount(0)
  await save.click()
  await expect(dlg).toBeHidden()

  // the row menu's "Comes out of" says the same, under its field
  await moneyOut.getByRole('button', { name: 'Row menu for London hotel' }).click()
  await page.getByRole('menuitem', { name: 'Comes out of…' }).click()
  await dlg.getByLabel('Single amounts in this row come out of').selectOption({ label: 'Savings account: Dollar savings' })
  await expect(third).toHaveText('"London hotel" is in GBP, so it can come out of an account in GBP or in EUR. "Dollar savings" is in USD.')
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled()
})

test('a conversion is recorded under the amount: two figures give the third, it counts as recorded, and it can be changed and removed', async ({ page }) => {
  // the service answers with the days it has; the panel takes the last one on or before the day it asks for
  await page.route('https://api.frankfurter.dev/**', (r) => r.fulfill({ json: { rates: { '2026-10-30': { USD: 1.1 }, '2026-11-02': { USD: 1.25 } } } }))
  await loadDemo(page)
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Statement' }).click()
  const moneyIn = page.getByRole('region', { name: 'Money in' })
  const dlg = page.getByRole('dialog')
  await moneyIn.getByRole('button', { name: 'Add income row' }).click()
  await moneyIn.getByLabel('New income row name').fill('Freelance')
  await moneyIn.getByRole('button', { name: 'Add', exact: true }).click()
  await dlg.getByLabel('Currency of Freelance').selectOption('USD')
  await dlg.getByLabel('Amount in USD').fill('1000')

  // the amount in euros that arrived: the rate follows from the two amounts
  await dlg.getByRole('button', { name: 'Record the conversion…' }).click()
  const panel = dlg.getByTestId('conversion-panel')
  await expect(panel.getByLabel('In EUR')).toHaveValue('800')
  await expect(panel.getByLabel('Rate, USD for 1 EUR')).toHaveValue('1.25')
  await panel.getByLabel('In EUR').fill('790')
  await expect(panel.getByLabel('Rate, USD for 1 EUR')).toHaveValue('1.2658')
  await expect(panel).toContainText('$1,000.00 = €790.00.')
  await dlg.screenshot({ path: 'e2e/output/conversion-panel.png' })
  await panel.getByRole('button', { name: 'Done' }).click()
  const line = dlg.getByTestId('conversion')
  await expect(line).toContainText('= €790.00')
  await expect(line).toContainText('recorded')
  // recording sets the amount to Done
  await expect(dlg.getByRole('radio', { name: 'Done' })).toBeChecked()
  await dlg.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dlg).toBeHidden()

  // it counts as recorded: on the Statement, and in the Grid as "=" instead of "≈"
  const row = moneyIn.locator('[data-line]').filter({ hasText: 'Freelance' }).first()
  await expect(row).toContainText('€790.00')
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Grid' }).click()
  await expect(page.getByRole('button', { name: /^Freelance Nov 2026: .*recorded as €790/ })).toBeVisible()
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Statement' }).click()

  // changed: the official rate of a day, then Cancel puts back what was recorded
  await row.getByRole('button', { name: /^Freelance:/ }).click()
  await expect(line).toContainText('= €790.00')
  await line.getByRole('button', { name: 'Change…' }).click()
  await panel.getByRole('button', { name: 'Use' }).click()
  await expect(panel.getByLabel('Rate, USD for 1 EUR')).toHaveValue('1.25')
  await expect(panel).toContainText('ECB rate of 2 Nov 2026')
  await expect(panel.getByLabel('In EUR')).toHaveValue('800')
  await panel.getByRole('button', { name: 'Cancel' }).click()
  await expect(line).toContainText('= €790.00')

  // while it is recorded the row keeps its currency
  await dlg.getByLabel('Currency of Freelance').selectOption('GBP')
  await expect(dlg.getByTestId('third-currency')).toHaveText('"Freelance" has a conversion recorded in Nov 2026, so its currency stays USD. Remove the conversion there first.')
  await expect(dlg.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await dlg.getByLabel('Currency of Freelance').selectOption('USD')

  // removed, the month's rate counts again
  await line.getByRole('button', { name: 'Remove' }).click()
  await expect(dlg.getByRole('button', { name: 'Record the conversion…' })).toBeVisible()
  await dlg.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dlg).toBeHidden()
  await expect(row).toContainText('€800.00')

  // euros and a rate: the amount in dollars follows into its field
  await row.getByRole('button', { name: /^Freelance:/ }).click()
  await dlg.getByRole('button', { name: 'Record the conversion…' }).click()
  await panel.getByLabel('In EUR').fill('750')
  await panel.getByLabel('Rate, USD for 1 EUR').fill('1.2')
  await expect(dlg.getByLabel('Amount in USD')).toHaveValue('900')
  await expect(panel).toContainText('$900.00 = €750.00.')

  // itemized, each item has its own
  await dlg.getByRole('tab', { name: 'Itemized' }).click()
  await dlg.getByRole('button', { name: 'Record the conversion of this item…' }).click()
  await dlg.getByLabel('In EUR of this item').fill('790')
  await expect(dlg.getByLabel('Rate, USD for 1 EUR of this item')).toHaveValue('1.2658')
  await dlg.getByRole('button', { name: 'Done', exact: true }).click()
  await dlg.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dlg).toBeHidden()
  await expect(row).toContainText('€790.00')
})

test('a virtual account in a dollar savings account is kept in dollars, and stays in a dollar account', async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (r) => r.fulfill({ json: { rates: { '2026-11-02': { USD: 1.25 } } } }))
  await loadDemo(page)
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Household' }).click()
  await page.getByRole('button', { name: 'Add account' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Name', { exact: true }).fill('Dollar savings')
  await dlg.getByLabel('Type').selectOption('savings')
  await dlg.getByRole('button', { name: /^More options/ }).click()
  await dlg.getByLabel('Currency').selectOption('USD')
  await dlg.getByLabel(/^Holds at the start of/).fill('1000')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg).toBeHidden()

  // the form asks in dollars, and says why
  await page.getByRole('button', { name: 'Add virtual account' }).click()
  await dlg.getByLabel('Name', { exact: true }).fill('Holidays')
  await dlg.getByLabel('Held in').selectOption({ label: 'Dollar savings (USD)' })
  await expect(dlg.getByTestId('pool-currency')).toContainText('Kept in USD, as "Dollar savings" is')
  await dlg.getByLabel('Already in it (USD)').fill('200')
  await dlg.getByLabel(/^Set aside each month/).fill('80')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg).toBeHidden()
  // 200 dollars, and 80 euros set aside in November arrive as 100 dollars
  await expect(page.locator('li').filter({ hasText: /^Holidays/ })).toContainText('US$300.00 now')

  // the Grid: in dollars, with its worth in euros beneath
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Grid' }).click()
  const holidays = page.getByRole('row', { name: /^Virtual account · Holidays/ })
  await expect(holidays.first()).toContainText('$300.00')
  // its sub-row reads the name out with it
  await expect(holidays.nth(1)).toContainText('in EUR')
  await expect(holidays.nth(1)).toContainText('€240.00')
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Household' }).click()

  // moved to a savings account in euros: refused on the spot
  await page.locator('li').filter({ hasText: /^Holidays/ }).getByRole('button', { name: 'Edit' }).click()
  await dlg.getByLabel('Held in').selectOption({ label: 'Savings' })
  await expect(dlg.getByTestId('pool-moved')).toHaveText('"Holidays" is kept in USD, the currency of the savings account that holds it, so it can move to a savings account in USD. "Savings" is in EUR.')
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled()
})

test('a foreign-currency account shows its household-currency value beneath', async ({ page }) => {
  // the rate service cannot be reached: the rate is typed by hand
  await page.route('https://api.frankfurter.dev/**', (r) => r.abort())
  await loadDemo(page)
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Household' }).click()
  await page.getByRole('button', { name: 'Add account' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Name', { exact: true }).fill('Broker')
  await dlg.getByLabel('Type').selectOption('investment')
  await dlg.getByRole('button', { name: /^More options/ }).click()
  await dlg.getByLabel('Currency').selectOption('USD')
  await dlg.getByLabel(/^Holds at the start of/).fill('10000')
  await dlg.getByLabel('Growth per year (%)').fill('0')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg).toBeHidden()
  const nov = page.getByLabel('1 EUR in USD for Nov 2026')
  await nov.fill('1.25')
  await nov.press('Tab')
  await expect(page.getByText('manual', { exact: true }).first()).toBeVisible()

  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Grid' }).click()
  await expect(page.getByRole('rowheader', { name: 'Broker · in EUR' })).toBeVisible()
  await expect(page.getByRole('row', { name: /^Broker · in EUR/ })).toContainText('€8,000.00')

  // the Statement counts it in the household currency
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Statement' }).click()
  await expect(page.getByRole('region', { name: 'Assets' }).locator('[data-line^="acc:"]').filter({ hasText: 'Broker' })).toContainText('€8,000.00')
})

test('an expense deducted from an income: the tag, the net line and the editor block', async ({ page }) => {
  await loadDemo(page)
  await page.getByRole('button', { name: 'Row menu for Health' }).click()
  await page.getByRole('menuitem', { name: 'Deducted from an income…' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('This expense is taken off', { exact: true }).selectOption({ label: 'Sam – Salary' })
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg).toBeHidden()
  await expect(page.getByRole('row', { name: /^Health/ })).toContainText('out of Sam – Salary')

  // Health is €30 a month in the demo: the salary shows what is left, and the editor lists the deduction
  const salary = page.getByRole('button', { name: /^Sam – Salary Nov 2026: €4,200\.00, net €4/ })
  await expect(salary).toBeVisible()
  await salary.click()
  const block = page.getByTestId('deductions')
  await expect(block).toContainText('Health')
  await expect(block).toContainText('−€30.00')
  await expect(block).toContainText('€4,170.00')
  await page.screenshot({ path: 'e2e/output/deduction.png' })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()

  // the menu now names the income; the Statement carries the net beside the salary
  await page.getByRole('button', { name: 'Row menu for Health' }).click()
  await expect(page.getByRole('menuitem', { name: 'Deducted from Sam – Salary…' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Statement' }).click()
  await expect(page.getByRole('region', { name: 'Money in' }).getByText('net €4,170.00')).toBeVisible()
})

test('a row can follow a share of another row', async ({ page }) => {
  await loadDemo(page)
  await page.getByRole('button', { name: 'Row menu for To investments' }).click()
  await page.getByRole('menuitem', { name: 'Follow another row…' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Same amount as').selectOption({ label: 'Robin – Child benefit' })
  await dlg.getByLabel('Share (%)', { exact: true }).fill('50')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await saveAnyway(page)
  await expect(dlg).toBeHidden()
  const row = page.getByRole('row', { name: /^To investments/ })
  await expect(row).toContainText('= 50% of Robin – Child benefit')
  // the child benefit is €255 in the demo
  await expect(row).toContainText('€127.50')
})

test('"Belongs to" gives a row to one adult, and Per person under the Statement counts it as theirs', async ({ page }) => {
  await loadDemo(page)
  const statement = async () => page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Statement' }).click()
  const perPerson = page.getByTestId('per-person')
  const ownSpending = perPerson.getByRole('row', { name: /^Own spending/ })
  await statement()
  await expect(perPerson.getByRole('heading', { name: 'Per person' })).toBeVisible()
  await expect(perPerson.getByRole('columnheader')).toHaveText(['Sam', 'Alex'])
  await expect(perPerson.getByRole('row', { name: /^Income/ })).toContainText('€4,200.00')
  await expect(ownSpending).toContainText('€110.00')
  await expect(ownSpending).not.toContainText('€810.00')

  // who a row is for is all the dialog asks, for an income row too
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Grid' }).click()
  await page.getByRole('button', { name: 'Row menu for Other income' }).click()
  await page.getByRole('menuitem', { name: 'Belongs to…' }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByLabel('This row is for', { exact: true })).toBeVisible()
  await expect(dlg.getByRole('checkbox')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(dlg).toBeHidden()

  await page.getByRole('button', { name: 'Row menu for Groceries' }).click()
  await page.getByRole('menuitem', { name: 'Belongs to…' }).click()
  await dlg.getByLabel('This row is for', { exact: true }).selectOption({ label: 'Sam' })
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg).toBeHidden()

  // the groceries are Sam's own spending now; nothing splits them between the adults
  await statement()
  await expect(ownSpending).toContainText('€810.00')
  await expect(page.getByText('Who pays what')).toHaveCount(0)
})

test('a savings account kept in dollars: what goes into it arrives converted at the month\'s rate', async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (r) => r.fulfill({ json: { rates: { '2026-10-01': { USD: 1.25 }, '2026-11-02': { USD: 1.25 } } } }))
  await loadDemo(page)
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Statement' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'November 2026' })).toBeVisible()
  const dlg = page.getByRole('dialog')
  const assets = page.getByRole('region', { name: 'Assets' })
  const moneyOut = page.getByRole('region', { name: 'Money out' })

  // a savings account in dollars that holds 1,000 of them, and gets 100 euros a month from November on
  await assets.getByRole('button', { name: 'Add account' }).click()
  await dlg.getByLabel('Name', { exact: true }).fill('Dollar savings')
  await dlg.getByLabel('Type').selectOption('savings')
  await dlg.getByRole('button', { name: /^More options/ }).click()
  await dlg.getByLabel('Currency').selectOption('USD')
  await dlg.getByLabel(/^Holds at the start of .*\(USD\)$/).fill('1000')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg.getByRole('heading', { name: 'How much goes to Dollar savings?' })).toBeVisible()
  await dlg.getByLabel('Amount per month in EUR').fill('100')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg).toBeHidden()

  // 100 euros left the month; at 1 EUR = 1.25 USD they are 125 dollars: the account holds 1,125 dollars, worth 900 euros
  await expect(page.getByTestId('rate-chip')).toHaveText('1 EUR = 1.25 USD')
  await expect(moneyOut.getByRole('button', { name: 'To Dollar savings: €100.00' })).toBeVisible()
  const line = assets.locator('[data-line^="acc:"]').filter({ hasText: 'Dollar savings' })
  await expect(line).toContainText('1,125.00')
  await expect(line).toContainText('€900.00')
  await page.screenshot({ path: 'e2e/output/statement-dollar-savings.png', fullPage: true })

  // typed in the account's own currency, the amount arrives as typed: 200 dollars are 200 dollars
  await moneyOut.getByRole('button', { name: 'To Dollar savings: €100.00' }).click()
  await dlg.getByLabel('Currency of To Dollar savings').selectOption('USD')
  await dlg.getByLabel('Amount in USD').fill('200')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg).toBeHidden()
  await expect(line).toContainText('1,200.00')
  await expect(line).toContainText('€960.00')
})
