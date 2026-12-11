import { expect, openMonth, test, type Locator, type Page } from './test'

async function openStatement(page: Page) {
  await page.goto('?demo=1')
  await page.getByRole('button', { name: 'Load the demo household' }).click()
  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Statement' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Statement' })).toBeVisible()
}

const settled = (dlg: Locator) => dlg.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => undefined))

/** Fill the installments form; a figure left out is the one the form works out. */
async function fillPlan(dlg: Locator, plan: { what: string; payment?: string; payments?: string; total?: string; first?: [month: string, year: string] }) {
  await expect(dlg.getByRole('heading', { name: 'Installments' })).toBeVisible()
  await dlg.getByLabel('What').fill(plan.what)
  if (plan.payment) await dlg.getByLabel('Each payment (EUR)').fill(plan.payment)
  if (plan.payments) await dlg.getByLabel('Payments', { exact: true }).fill(plan.payments)
  if (plan.total) await dlg.getByLabel('Total (EUR)').fill(plan.total)
  if (plan.first) {
    await dlg.getByLabel('First payment in: month').selectOption({ label: plan.first[0] })
    await dlg.getByLabel('First payment in: year').selectOption({ label: plan.first[1] })
  }
}

test.describe('installments', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a plan is entered with any two of its figures, stands under "Installments" with what is left, and its payment is an expense until the last one', async ({ page }) => {
    await openStatement(page)
    await openMonth(page, 'November 2026')
    const moneyOut = page.getByRole('region', { name: 'Money out' })
    const claims = page.getByRole('region', { name: 'Debts and net worth' })
    const dlg = page.getByRole('dialog')

    // payment and number of payments: the total is worked out, and the line says what saving makes
    await claims.getByRole('button', { name: 'Add installments' }).click()
    await fillPlan(dlg, { what: 'Sofa', payment: '100', payments: '12' })
    await expect(dlg.getByLabel('Total (EUR)')).toHaveValue('1200')
    await expect(dlg.getByTestId('plan-summary')).toHaveText('12 payments · €1,200.00 in all · last one in October 2027')
    await dlg.getByLabel('Category').selectOption({ label: 'Housing' })
    await settled(dlg)
    await page.screenshot({ path: 'e2e/output/installments-form.png' })
    await dlg.getByRole('button', { name: 'Add installments' }).click()
    await expect(dlg).toBeHidden()

    // under its own heading inside Debts, with what is still owed after November's payment and how many are left
    const heading = claims.locator('[data-line="installments"]')
    await expect(heading).toContainText('Installments')
    await expect(heading).toContainText('€1,100.00')
    const sofa = claims.locator('[data-line^="acc:"]').filter({ hasText: 'Sofa' })
    await expect(sofa).toContainText('€1,100.00')
    await expect(sofa.locator('[data-installments]')).toHaveText('11 of 12 left')
    // the payment is an expense of the month, in the category that was picked, and repeats
    await expect(moneyOut.getByRole('button', { name: /^Sofa – Payment: €100\.00/ })).toBeVisible()
    // both halves still balance
    expect((await page.getByTestId('total-assets').innerText()).replace(/^Total\s*/, '')).toBe((await page.getByTestId('total-claims').innerText()).replace(/^Total\s*/, ''))

    // total and number of payments, for a plan that began in February: it starts now, owing what is left
    await claims.getByRole('button', { name: 'Add installments' }).click()
    await fillPlan(dlg, { what: 'Phone', total: '600', payments: '12', first: ['February', '2026'] })
    await expect(dlg.getByLabel('Each payment (EUR)')).toHaveValue('50')
    await expect(dlg.getByTestId('plan-summary')).toHaveText('3 of 12 left · €150.00 still owed · last one in January 2027')
    await dlg.getByRole('button', { name: 'Add installments' }).click()
    await expect(dlg).toBeHidden()
    const phone = claims.locator('[data-line^="acc:"]').filter({ hasText: 'Phone' })
    await expect(phone).toContainText('€100.00')
    await expect(phone.locator('[data-installments]')).toHaveText('2 of 12 left')
    await expect(heading).toContainText('€1,200.00')

    // a total that does not divide evenly: the form says what the last payment is
    await claims.getByRole('button', { name: 'Add installments' }).click()
    await fillPlan(dlg, { what: 'Bed', total: '1000', payments: '3' })
    await expect(dlg.getByLabel('Each payment (EUR)')).toHaveValue('333.34')
    await expect(dlg.getByTestId('plan-summary')).toContainText('The last payment is €333.32.')
    // a plan whose payments are all over is refused, with the reason
    await fillPlan(dlg, { what: 'Bed', first: ['September', '2026'], payments: '2' })
    await expect(dlg.getByTestId('plan-summary')).toHaveText('The last payment was in October 2026, so nothing is left to plan.')
    await expect(dlg.getByRole('button', { name: 'Add installments' })).toBeDisabled()
    await dlg.getByRole('button', { name: 'Cancel' }).click()

    // after the last payment the row brings nothing and the plan owes nothing
    await openMonth(page, 'January 2027')
    await expect(phone).toContainText('€0.00')
    await expect(phone.locator('[data-installments]')).toHaveCount(0)
    // January has not come: nothing is asked yet
    await expect(claims.locator('[data-paid-off]')).toHaveCount(0)

    // the Household page calls it what it is
    await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Household' }).click()
    const account = page.getByRole('listitem').filter({ hasText: 'Sofa' }).first()
    await expect(account).toContainText('installments')
    await expect(account.locator('[data-installments]')).toHaveText('11 of 12 left')
    await account.getByRole('button', { name: 'Edit' }).click()
    await expect(dlg.getByTestId('acc-plan')).toHaveText('Installment plan: 12 payments of €100.00, €1,200.00 in all, from November 2026 to October 2027.')
    await dlg.getByRole('button', { name: 'Cancel' }).click()
  })

  test('a plan that is paid off asks on its line: taken off the list it is gone from the next month, kept it stays', async ({ page }) => {
    await openStatement(page)
    await openMonth(page, 'November 2026')
    const moneyOut = page.getByRole('region', { name: 'Money out' })
    const claims = page.getByRole('region', { name: 'Debts and net worth' })
    const dlg = page.getByRole('dialog')

    // three payments from September: November's is the last
    await claims.getByRole('button', { name: 'Add installments' }).click()
    await fillPlan(dlg, { what: 'Bike', payment: '200', payments: '3', first: ['September', '2026'] })
    await expect(dlg.getByTestId('plan-summary')).toHaveText('1 of 3 left · €200.00 still owed · last one in November 2026')
    await dlg.getByRole('button', { name: 'Add installments' }).click()
    await expect(dlg).toBeHidden()
    const bike = claims.locator('[data-line^="acc:"]').filter({ hasText: 'Bike' })
    await expect(bike).toContainText('€0.00')
    const asks = claims.locator('[data-paid-off]')
    await expect(asks).toContainText('Paid off in November 2026.')
    await page.screenshot({ path: 'e2e/output/installments-paid-off.png', fullPage: true })

    // off the list: November keeps it, December no longer has it or its payment row
    await asks.getByRole('button', { name: 'Take Bike off the list' }).click()
    await expect(page.getByText('"Bike" is off the list from December 2026 on.')).toBeVisible()
    await expect(asks).toHaveCount(0)
    await expect(bike).toBeVisible()
    await expect(moneyOut.getByRole('button', { name: /^Bike – Payment: €200\.00/ })).toBeVisible()
    await openMonth(page, 'December 2026')
    await expect(bike).toHaveCount(0)
    await expect(moneyOut.getByRole('button', { name: /^Bike – Payment/ })).toHaveCount(0)

    // one Undo brings it back, and it asks again; kept, it stays at nothing owed and stops asking
    await page.getByRole('button', { name: 'Undo' }).first().click()
    await openMonth(page, 'November 2026')
    await expect(asks).toContainText('Paid off in November 2026.')
    await asks.getByRole('button', { name: 'Keep Bike on the list' }).click()
    await expect(asks).toHaveCount(0)
    await expect(bike).toContainText('€0.00')
    await openMonth(page, 'December 2026')
    await expect(bike).toContainText('€0.00')
  })

  test('a loan that is paid off asks the same, and "Pays off a loan or card" offers a new plan', async ({ page }) => {
    await openStatement(page)
    await openMonth(page, 'November 2026')
    const moneyOut = page.getByRole('region', { name: 'Money out' })
    const claims = page.getByRole('region', { name: 'Debts and net worth' })
    const dlg = page.getByRole('dialog')

    await claims.getByRole('button', { name: 'Add a card or loan' }).click()
    await dlg.getByLabel('Name', { exact: true }).fill('Small loan')
    await dlg.getByLabel('Type').selectOption('loan')
    await dlg.getByLabel('Owed at the start of September 2026 (EUR)').fill('250')
    await dlg.getByRole('button', { name: 'Save' }).click()
    await expect(dlg.getByRole('heading', { name: 'Small loan – Payment · November 2026' })).toBeVisible()
    await dlg.getByLabel('Amount in EUR').fill('250')
    await dlg.getByRole('button', { name: 'Save' }).click()
    await expect(dlg).toBeHidden()
    const asks = claims.locator('[data-paid-off]')
    await expect(asks).toContainText('Paid off in November 2026.')
    // the demo's card is at nothing owed in no month, and a card would not be asked anyway: one question on the page
    await expect(asks).toHaveCount(1)
    await asks.getByRole('button', { name: 'Take Small loan off the list' }).click()
    await expect(asks).toHaveCount(0)

    // the row form: a payment row can come with a new plan
    await moneyOut.getByRole('button', { name: 'Add row without a category' }).click()
    await moneyOut.getByLabel('What the new expense row does').selectOption({ label: 'Pays off a loan or card' })
    await moneyOut.getByLabel('Account for the new expense row').selectOption({ label: 'New installment plan…' })
    await expect(moneyOut.getByTestId('add-row-text')).toHaveText('Add opens the form of the new installment plan. Saving it makes the plan and the row that pays it together.')
    await moneyOut.getByRole('button', { name: 'Add', exact: true }).click()
    await fillPlan(dlg, { what: 'Washer', payment: '40', payments: '10' })
    await dlg.getByRole('button', { name: 'Add installments' }).click()
    await expect(dlg).toBeHidden()
    await expect(moneyOut.getByRole('button', { name: /^Washer – Payment: €40\.00/ })).toBeVisible()
    await expect(claims.locator('[data-line^="acc:"]').filter({ hasText: 'Washer' }).locator('[data-installments]')).toHaveText('9 of 10 left')
  })
})
