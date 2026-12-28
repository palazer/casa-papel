import { expect, openMonth, test, type Locator, type Page } from './test'

/**
 * Archiving starts at the month on screen, and a row for something paid once can stand in its month alone
 * ("Show this row in the other months too", unticked). The tests' month is November 2026.
 */
const BOX = 'Show this row in the other months too'
const settled = (dlg: Locator) => dlg.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => undefined))

async function openStatement(page: Page) {
  await page.goto('?demo=1')
  await page.getByRole('button', { name: 'Load the demo household' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Statement' })).toBeVisible()
  const moneyOut = page.getByRole('region', { name: 'Money out' })
  return { moneyOut, assets: page.getByRole('region', { name: 'Assets' }), dlg: page.getByRole('dialog'), fee: moneyOut.getByRole('button', { name: /^Broker fee/ }) }
}
/** "Add row" inside Housing; its dialog opens for the amount. */
async function addFee(moneyOut: Locator, dlg: Locator) {
  await moneyOut.getByRole('button', { name: 'Housing', exact: true }).click()
  await moneyOut.getByRole('button', { name: 'Add row to Housing' }).click()
  await moneyOut.getByLabel('New expense row name').fill('Broker fee')
  await moneyOut.getByLabel('New expense row name').press('Enter')
  await expect(dlg.getByRole('heading', { name: /Broker fee/ })).toBeVisible()
  await dlg.getByLabel('Amount in EUR').fill('450')
}

test.describe('the month on screen', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('is where archiving starts on the Statement, for a row, an account and a virtual account, and where "Comes out of…" does', async ({ page }) => {
    const { moneyOut, assets, dlg } = await openStatement(page)
    await openMonth(page, 'January 2027')
    await moneyOut.getByRole('button', { name: 'Living', exact: true }).click()

    await moneyOut.getByRole('button', { name: 'Row menu for Groceries' }).click()
    await page.getByRole('menuitem', { name: 'Archive or delete…' }).click()
    await expect(dlg.getByRole('button', { name: 'Archive from Jan 2027' })).toBeEnabled()
    await expect(dlg.getByText('Hidden from Jan 2027 on; its amounts in 12 later months no longer count')).toBeVisible()
    // another month can still be picked
    await dlg.getByLabel('Archive from: month').selectOption({ label: 'March' })
    await expect(dlg.getByRole('button', { name: 'Archive from Mar 2027' })).toBeEnabled()
    await dlg.getByRole('button', { name: 'Cancel' }).click()

    await moneyOut.getByRole('button', { name: 'Row menu for Groceries' }).click()
    await page.getByRole('menuitem', { name: 'Comes out of…' }).click()
    await expect(dlg.getByText('From Jan 2027 on')).toBeVisible()
    await dlg.getByRole('button', { name: 'Cancel' }).click()

    await assets.getByRole('button', { name: 'Account menu for Index fund' }).click()
    await page.getByRole('menuitem', { name: 'Archive or delete…' }).click()
    await expect(dlg.getByRole('button', { name: 'Archive from Jan 2027' })).toBeVisible()
    await dlg.getByRole('button', { name: 'Cancel' }).click()

    await page.getByRole('button', { name: 'Expand all' }).click()
    await assets.getByRole('button', { name: 'Virtual account menu for Travel' }).click()
    await page.getByRole('menuitem', { name: 'Edit…' }).click()
    await dlg.getByRole('button', { name: 'Archive or delete…' }).click()
    await expect(dlg.getByRole('heading', { name: 'Virtual account "Travel"' })).toBeVisible()
    await expect(dlg.getByRole('button', { name: 'Archive from Jan 2027' })).toBeVisible()
    await dlg.getByRole('button', { name: 'Cancel' }).click()

    // archived there, the row is gone from January and still in December
    await moneyOut.getByRole('button', { name: 'Row menu for Groceries' }).click()
    await page.getByRole('menuitem', { name: 'Archive or delete…' }).click()
    await dlg.getByRole('button', { name: 'Archive from Jan 2027' }).click()
    await expect(dlg).toBeHidden()
    await expect(moneyOut.getByRole('button', { name: /^Groceries/ })).toHaveCount(0)
    await openMonth(page, 'December 2026')
    await expect(moneyOut.getByRole('button', { name: /^Groceries: €700\.00/ })).toBeVisible()
  })

  test('a screen without one month offers the current month', async ({ page }) => {
    const { dlg } = await openStatement(page)
    await openMonth(page, 'January 2027')
    const screens = page.getByRole('navigation', { name: 'Screens' })
    await screens.getByRole('link', { name: 'Grid' }).click()
    await page.getByRole('button', { name: 'Row menu for Groceries' }).click()
    await page.getByRole('menuitem', { name: 'Archive or delete…' }).click()
    await expect(dlg.getByRole('button', { name: 'Archive from Nov 2026' })).toBeVisible()
    await dlg.getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('link', { name: 'Household' }).click()
    await page.getByRole('listitem').filter({ hasText: 'Robin' }).getByRole('button', { name: 'Archive or delete…' }).first().click()
    await expect(dlg.getByRole('button', { name: 'Archive from Nov 2026' })).toBeVisible()
    await dlg.getByRole('button', { name: 'Cancel' }).click()
  })
})

test.describe('a row for one month alone', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('stands in its month and in no other, comes back with the box, and is listed with "Restore"', async ({ page }) => {
    const { moneyOut, dlg, fee } = await openStatement(page)
    await openMonth(page, 'December 2026')
    await addFee(moneyOut, dlg)
    const box = dlg.getByRole('checkbox', { name: BOX })
    // an amount for the following months needs the row there: no box
    await dlg.getByRole('radio', { name: 'This and following months' }).click()
    await expect(box).toHaveCount(0)
    await dlg.getByRole('radio', { name: 'Only this month' }).click()
    await expect(box).toBeChecked()
    await expect(dlg.getByTestId('scope-says')).toHaveText('Only December 2026. January 2027 stays empty.')
    await settled(dlg)
    await page.screenshot({ path: 'e2e/output/one-time-ticked.png' })
    await box.uncheck()
    await expect(dlg.getByTestId('scope-says')).toHaveText('Only December 2026. The row shows in no other month. To bring it back, tick the box again, or use "Restore" under Household → "Archived rows".')
    await page.screenshot({ path: 'e2e/output/one-time-unticked.png' })
    await dlg.getByRole('button', { name: 'Save' }).click()
    await expect(dlg).toBeHidden()

    await expect(fee).toHaveAccessibleName('Broker fee: €450.00')
    for (const other of ['January 2027', 'November 2026', 'September 2026']) {
      await openMonth(page, other)
      await expect(moneyOut.getByRole('button', { name: 'Add row to Housing' })).toBeVisible()
      await expect(fee, other).toHaveCount(0)
    }

    // opened again it says how it stands; ticked, the row is back in the other months
    await openMonth(page, 'December 2026')
    await fee.click()
    await expect(dlg.getByRole('radio', { name: 'Only this month' })).toBeChecked()
    await expect(box).not.toBeChecked()
    await box.check()
    await expect(dlg.getByTestId('scope-says')).toHaveText('Only December 2026. January 2027 stays empty.')
    await dlg.getByRole('button', { name: 'Save' }).click()
    await expect(dlg).toBeHidden()
    await openMonth(page, 'January 2027')
    await expect(fee).toBeVisible()

    // Undo puts it away again, and Household lists it
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(fee).toHaveCount(0)
    await page.getByRole('link', { name: 'Household' }).click()
    const archived = page.getByRole('listitem').filter({ hasText: 'Broker fee' }).filter({ hasText: 'since Jan 2027' })
    await archived.getByRole('button', { name: 'Restore' }).click()
    await expect(page.getByRole('heading', { name: 'Archived rows' })).toHaveCount(0)
    await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Statement' }).click()
    // a category someone opened is folded again after another screen
    await moneyOut.getByRole('button', { name: 'Housing', exact: true }).click()
    await expect(fee).toBeVisible()
  })

  test('a list of items has the box too, and a row with amounts in other months has none', async ({ page }) => {
    const { moneyOut, dlg, fee } = await openStatement(page)
    await addFee(moneyOut, dlg)
    await dlg.getByRole('tab', { name: 'Itemized' }).click()
    await dlg.getByRole('button', { name: 'Add item' }).click()
    await dlg.getByLabel('Item label').fill('Broker')
    await dlg.getByLabel('Item amount').fill('300')
    await dlg.getByRole('radio', { name: 'Only this month' }).click()
    await dlg.getByRole('checkbox', { name: BOX }).uncheck()
    await settled(dlg)
    await page.screenshot({ path: 'e2e/output/one-time-items.png' })
    await dlg.getByRole('button', { name: 'Save' }).click()
    await expect(dlg).toBeHidden()
    await expect(fee).toHaveAccessibleName(/^Broker fee: €300\.00/)
    await openMonth(page, 'December 2026')
    await expect(moneyOut.getByRole('button', { name: 'Add row to Housing' })).toBeVisible()
    await expect(fee).toHaveCount(0)

    await moneyOut.getByRole('button', { name: 'Living', exact: true }).click()
    await moneyOut.getByRole('button', { name: /^Groceries: / }).click()
    await dlg.getByRole('radio', { name: 'Only this month' }).click()
    await expect(dlg.getByTestId('scope-says')).toContainText('Only December 2026.')
    await expect(dlg.getByRole('checkbox', { name: BOX })).toHaveCount(0)
  })
})

test.describe('a row for one month alone, on a phone in Turkish', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'tr-TR' })

  test('the box and its sentence fit, and the row stands in its month alone', async ({ page }) => {
    await page.goto('?demo=1')
    await page.getByRole('button', { name: 'Demo haneyi yükle' }).click()
    const out = page.getByRole('region', { name: 'Çıkan para' })
    const dlg = page.getByRole('dialog')
    await out.getByRole('button', { name: 'Gider satırı ekle' }).click()
    await out.getByRole('textbox').first().fill('Komisyon')
    await out.getByRole('textbox').first().press('Enter')
    await dlg.getByLabel('Tutar (EUR)').fill('450')
    await dlg.getByRole('radio', { name: 'Yalnızca bu ay' }).click()
    await dlg.getByRole('checkbox', { name: 'Bu satırı diğer aylarda da göster' }).uncheck()
    await expect(dlg.getByTestId('scope-says')).toContainText('Satır başka hiçbir ayda görünmez.')
    await settled(dlg)
    await page.screenshot({ path: 'e2e/output/one-time-phone-tr.png' })
    // nothing in the dialog is wider than the phone
    expect(await dlg.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await dlg.getByRole('button', { name: 'Kaydet' }).click()
    await expect(dlg).toBeHidden()
    const fee = out.getByRole('button', { name: /^Komisyon: / })
    await expect(fee).toBeVisible()
    await page.getByRole('navigation', { name: 'Aylar' }).locator('[data-month="2026-12"]').click()
    await expect(fee).toHaveCount(0)
  })
})
