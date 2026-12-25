import { expect, test } from './test'
import { RELEASES } from '../src/app/releases'

const VERSION = `v${RELEASES[0].version}`

/** The version on screen and "What's new" behind it (DESIGN.md §14). */
test.describe('the version on a computer', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('stands in the top right corner of every screen, and opens the list of releases, the newest first', async ({ page }) => {
    await page.goto('?demo=1')
    // the welcome screen has it too
    const version = page.getByRole('main').getByTestId('version')
    await expect(version).toHaveText(VERSION)
    await page.getByRole('button', { name: 'Load the demo household' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Statement' })).toBeVisible()
    await expect(version).toHaveText(VERSION)
    await expect(version).toHaveAccessibleName(`Version ${VERSION}: what's new`)
    // a device that never opened the list is told nothing
    await expect(version).not.toHaveAttribute('data-unseen')
    await page.screenshot({ path: 'e2e/output/version-corner.png' })

    await version.click()
    const dlg = page.getByRole('dialog')
    await expect(dlg.getByRole('heading', { name: 'What\'s new' })).toBeVisible()
    const releases = dlg.locator('[data-release]')
    await expect(releases).toHaveCount(RELEASES.length)
    await expect(releases.first()).toContainText(VERSION)
    await expect(releases.first()).toContainText('this version')
    await expect(releases.first().getByRole('heading')).toHaveText('Drag lines into order')
    await expect(releases.last()).toContainText('v1.0.0')
    await expect(releases.last()).toContainText('11 Nov 2026')
    await expect(dlg.getByText('this version')).toHaveCount(1)
    await page.screenshot({ path: 'e2e/output/version-whats-new.png' })
    await page.keyboard.press('Escape')
    await expect(dlg).toBeHidden()
  })

  test('a dot says the app has updated since the list was last opened, and goes once it is opened', async ({ page }) => {
    // this device last opened the list on an older version
    await page.addInitScript(() => { if (!window.localStorage.getItem('casa.version.seen')) window.localStorage.setItem('casa.version.seen', JSON.stringify('1.10.0')) })
    await page.goto('?demo=1')
    await page.getByRole('button', { name: 'Load the demo household' }).click()
    // the household's first screen is up: pressed while the welcome screen is still leaving, the list would go with it
    await expect(page.getByRole('heading', { level: 1, name: 'Statement' })).toBeVisible()
    const version = page.getByRole('main').getByTestId('version')
    await expect(version).toHaveAttribute('data-unseen', 'true')
    await expect(version).toHaveAttribute('title', 'Updated since you last looked')
    await page.screenshot({ path: 'e2e/output/version-dot.png' })
    await version.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(version).not.toHaveAttribute('data-unseen')
    // and it stays away after a reload
    await page.reload()
    await expect(version).toHaveText(VERSION)
    await expect(version).not.toHaveAttribute('data-unseen')
  })
})

test.describe('the version on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('stands in the same corner on every page, and opens the same list', async ({ page }) => {
    await page.goto('?demo=1')
    const version = page.getByRole('main').getByTestId('version')
    await expect(version).toHaveText(VERSION)
    await page.getByRole('button', { name: 'Load the demo household' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Statement' })).toBeVisible()
    await expect(version).toBeVisible()
    // at the right edge, level with the screen's name
    const [mark, title] = [await version.boundingBox(), await page.getByRole('heading', { level: 1 }).boundingBox()]
    expect(mark!.x + mark!.width).toBeGreaterThan(390 - 24)
    expect(mark!.y).toBeLessThan(title!.y + title!.height)
    await page.screenshot({ path: 'e2e/output/version-phone.png' })
    await version.click()
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'What\'s new' })).toBeVisible()
    await expect(page.getByRole('dialog').locator('[data-release]').first()).toContainText(VERSION)
    await page.screenshot({ path: 'e2e/output/version-phone-list.png' })
  })
})
