import { expect, openMonth, test, type Locator, type Page } from './test'

async function openStatement(page: Page) {
  await page.goto('?demo=1')
  await page.getByRole('button', { name: 'Load the demo household' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Statement' })).toBeVisible()
  await openMonth(page, 'November 2026')
}
const settled = (dlg: Locator) => dlg.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => undefined))
const perPerson = (page: Page) => page.getByTestId('per-person')
const lineOf = (side: Locator, name: string) => side.locator('[data-line]').filter({ has: side.page().getByRole('button', { name: new RegExp(`^${name}: `) }) }).last()

/** Row menu → "Paid by…" → a choice → Save. */
async function sayPaidBy(page: Page, side: Locator, row: string, who: string) {
  await side.getByRole('button', { name: `Row menu for ${row}` }).click()
  await page.getByRole('menuitem', { name: 'Paid by…' }).click()
  const dlg = page.getByRole('dialog', { name: 'Paid by' })
  await dlg.getByRole('combobox').selectOption({ label: who })
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg).toBeHidden()
}

test.describe('"Paid by"', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a row and a single amount say who pays; the line names them and "Per person" adds it up, with no figure changed', async ({ page }) => {
    await openStatement(page)
    const moneyOut = page.getByRole('region', { name: 'Money out' })
    const dlg = page.getByRole('dialog')
    // nobody is named yet: "Per person" reads as it always did
    await expect(perPerson(page).getByRole('rowheader')).toHaveText(['Income', 'Own spending', 'Pocket money', 'Leaves for the household'])
    const totalOut = await page.getByTestId('total-out').innerText()

    // the rent is Sam's to pay: from the row menu
    await moneyOut.getByRole('button', { name: 'Housing', exact: true }).click()
    await moneyOut.getByRole('button', { name: 'Row menu for The flat – Rent' }).click()
    await page.getByRole('menuitem', { name: 'Paid by…' }).click()
    const paidBy = page.getByRole('dialog', { name: 'Paid by' })
    await expect(paidBy.getByRole('combobox').locator('option')).toHaveText(['Household', 'Sam', 'Alex'])
    await paidBy.getByRole('combobox').selectOption({ label: 'Sam' })
    await settled(paidBy)
    await page.screenshot({ path: 'e2e/output/paid-by-dialog.png' })
    await paidBy.getByRole('button', { name: 'Save' }).click()
    await expect(paidBy).toBeHidden()
    await expect(lineOf(moneyOut, 'The flat – Rent').locator('[data-payer]')).toHaveText('Sam pays')
    await expect(perPerson(page).getByRole('rowheader')).toHaveText(['Income', 'Own spending', 'Pocket money', 'Leaves for the household', 'Pays', 'Left after paying'])
    await expect(perPerson(page).getByTestId('per-person-pays')).toHaveText('Pays€1,650.00€0.00')
    await expect(perPerson(page).getByTestId('per-person-left')).toHaveText('Left after paying+€1,940.00+€2,260.00')

    // the groceries are Alex's, said in the row's dialog; one amount of this month is Sam's
    await moneyOut.getByRole('button', { name: 'Living', exact: true }).click()
    await moneyOut.getByRole('button', { name: /^Groceries: / }).click()
    await dlg.getByTestId('row-paid-by').getByRole('combobox').selectOption({ label: 'Alex' })
    await dlg.getByRole('tab', { name: 'Itemized' }).click()
    await dlg.getByRole('button', { name: 'Add item' }).click()
    await dlg.getByLabel('Item label').last().fill('Butcher')
    await dlg.getByLabel('Item amount').last().fill('120')
    // an amount that says nothing follows its row, and says so
    const own = dlg.getByTestId('item-paid-by').last().getByRole('combobox')
    await expect(own.locator('option').first()).toHaveText('As the row: Alex')
    await own.selectOption({ label: 'Sam' })
    await settled(dlg)
    await page.screenshot({ path: 'e2e/output/paid-by-amounts.png' })
    await dlg.getByRole('button', { name: 'Save' }).click()
    await expect(dlg).toBeHidden()
    // the amounts differ, so each says its own and the row says none
    await moneyOut.getByRole('button', { name: 'Items of Groceries' }).click()
    const groceries = moneyOut.locator('[data-line]').filter({ hasText: 'Groceries' })
    await expect(moneyOut.locator('[data-line]').filter({ hasText: 'Butcher' }).locator('[data-payer]')).toHaveText('Sam pays')
    await expect(groceries.first().locator('[data-payer]')).toHaveCount(0)
    await expect(perPerson(page).getByTestId('per-person-pays')).toHaveText('Pays€1,770.00€700.00')
    await expect(perPerson(page).getByTestId('per-person-left')).toHaveText('Left after paying+€1,820.00+€1,560.00')

    // an adult's own row is counted under "Own spending" already: saying they pay it adds nothing
    await moneyOut.getByRole('button', { name: 'Personal', exact: true }).click()
    await sayPaidBy(page, moneyOut, 'Sam – Personal', 'Sam')
    await expect(perPerson(page).getByTestId('per-person-pays')).toHaveText('Pays€1,770.00€700.00')
    // savings can name someone too
    await sayPaidBy(page, moneyOut, 'To investments', 'Alex')
    await expect(perPerson(page).getByTestId('per-person-pays')).toHaveText('Pays€1,770.00€1,200.00')
    // income cannot
    await page.getByRole('region', { name: 'Money in' }).getByRole('button', { name: 'Row menu for Sam – Salary' }).click()
    await expect(page.getByRole('menuitem', { name: 'Paid by…' })).toHaveCount(0)
    await page.keyboard.press('Escape')

    // a mark: the month still adds up to the same total (the 120 that was added comes off what is left for savings)
    expect(totalOut).toBe(await page.getByTestId('total-out').innerText())
    await perPerson(page).scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'e2e/output/paid-by-per-person.png', fullPage: true })
  })

  test('with day-and-method planning on, the person a method belongs to pays unless "Paid by" says otherwise; the Calendar agrees', async ({ page }) => {
    await openStatement(page)
    const moneyOut = page.getByRole('region', { name: 'Money out' })
    // planning is off in the demo: its methods are hidden and name nobody
    await expect(perPerson(page).getByRole('rowheader')).toHaveCount(4)
    await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Household' }).click()
    await page.getByRole('checkbox', { name: 'Plan by day and method' }).click()
    await expect(page.getByRole('checkbox', { name: 'Plan by day and method' })).toBeChecked()
    await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Statement' }).click()
    // "Subscriptions" is paid with a method that is Sam's
    await expect(perPerson(page).getByTestId('per-person-pays')).toHaveText('Pays€18.00€0.00')
    await moneyOut.getByRole('button', { name: 'Fun', exact: true }).click()
    await expect(lineOf(moneyOut, 'Subscriptions').locator('[data-payer]')).toHaveText('Sam pays')

    // the row menu names what counts now, and "Household" said outright overrules the method
    await moneyOut.getByRole('button', { name: 'Row menu for Subscriptions' }).click()
    await page.getByRole('menuitem', { name: 'Paid by…' }).click()
    const paidBy = page.getByRole('dialog', { name: 'Paid by' })
    await expect(paidBy.getByRole('combobox').locator('option')).toHaveText(['As the method: Sam', 'Household', 'Sam', 'Alex'])
    await paidBy.getByRole('combobox').selectOption({ label: 'Alex' })
    await paidBy.getByRole('button', { name: 'Save' }).click()
    await expect(paidBy).toBeHidden()
    await expect(perPerson(page).getByTestId('per-person-pays')).toHaveText('Pays€0.00€18.00')

    // the Calendar's sums by person give the same answer, and its dialog holds the field
    await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Calendar' }).click()
    const people = page.getByTestId('payment-people')
    await expect(people).toContainText('Alex')
    await expect(people.getByRole('listitem').filter({ hasText: 'Alex' })).toContainText('€18.00')
    await page.getByRole('button', { name: /^Subscriptions: €18\.00/ }).click()
    const payment = page.getByRole('dialog', { name: 'Payment' })
    // the amount is one its schedule landed: the dialog stands on this month's amount, which follows its row
    await expect(payment.getByTestId('payment-paid-by').getByRole('combobox').locator('option').first()).toHaveText('As the row: Alex')
    await payment.getByTestId('payment-paid-by').getByRole('combobox').selectOption({ label: 'Household' })
    await payment.getByRole('button', { name: 'Save' }).click()
    await expect(payment).toBeHidden()
    await expect(people.getByRole('listitem').filter({ hasText: 'Alex' })).toHaveCount(0)
  })
})

test.describe('"Paid by" on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('"Per person" fits with its two new lines', async ({ page }) => {
    await openStatement(page)
    const moneyOut = page.getByRole('region', { name: 'Money out' })
    await moneyOut.getByRole('button', { name: 'Housing', exact: true }).click()
    await sayPaidBy(page, moneyOut, 'The flat – Rent', 'Sam')
    await expect(perPerson(page).getByTestId('per-person-left')).toContainText('+€1,940.00')
    await perPerson(page).scrollIntoViewIfNeeded()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.screenshot({ path: 'e2e/output/paid-by-phone.png' })
  })
})
