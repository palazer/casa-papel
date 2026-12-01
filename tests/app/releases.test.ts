import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { APP_VERSION, RELEASES, versionLabel } from '@/app/releases'
import { en } from '@/i18n/en'
import { tr } from '@/i18n/tr'

const parts = (version: string) => version.split('.').map(Number)
/** Above zero when `a` is the later version. */
const compare = (a: string, b: string) => {
  const [x, y] = [parts(a), parts(b)]
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

describe('the list of releases (DESIGN.md §14)', () => {
  it('the version on screen is the newest release, and package.json says the same', () => {
    const root = join(__dirname, '../..')
    expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version).toBe(APP_VERSION)
    const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
    expect([lock.version, lock.packages[''].version]).toEqual([APP_VERSION, APP_VERSION])
    expect(versionLabel(APP_VERSION)).toBe(`v${RELEASES[0].version}`)
  })

  it('every version has three numbers, and the list runs from the newest to the oldest, by version and by day', () => {
    for (const r of RELEASES) {
      expect(r.version, r.version).toMatch(/^\d+\.\d+\.\d+$/)
      expect(r.date, r.version).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
    for (let i = 1; i < RELEASES.length; i++) {
      expect(compare(RELEASES[i - 1].version, RELEASES[i].version), `${RELEASES[i - 1].version} after ${RELEASES[i].version}`).toBeGreaterThan(0)
      expect(RELEASES[i - 1].date >= RELEASES[i].date, `${RELEASES[i - 1].version} is not older than ${RELEASES[i].version}`).toBe(true)
    }
  })

  it('each release has its words in both languages, and no words are left without a release', () => {
    const listed = RELEASES.map((r) => r.version).sort()
    expect(Object.keys(en.releases.notes).sort()).toEqual(listed)
    expect(Object.keys(tr.releases.notes).sort()).toEqual(listed)
    for (const notes of [en.releases.notes, tr.releases.notes]) {
      for (const [version, n] of Object.entries(notes)) {
        expect(n.title.length, version).toBeLessThanOrEqual(40)
        expect(n.items.length, version).toBeGreaterThanOrEqual(2)
        expect(n.items.length, version).toBeLessThanOrEqual(5)
        for (const line of n.items) expect(line.endsWith('.'), `${version}: ${line}`).toBe(true)
      }
    }
  })
})
