import { txt, type Messages } from '@/i18n'
import { readPref, writePref } from './prefs'

/**
 * The app's versions (DESIGN.md §14): one list, newest first, and the version on screen is its first entry. The words
 * of a release are in the catalogue (`src/i18n/en/releases.ts`), keyed by version; here is what does not change with
 * the language. A change someone would notice adds its release here, in both catalogues and in `package.json`, in the
 * same commit: a new feature raises the middle number, a smaller change or a fix the last.
 */
export type ReleaseVersion = keyof Messages['releases']['notes']

export interface Release {
  version: ReleaseVersion
  /** The day it went live, YYYY-MM-DD. */
  date: string
}

export const RELEASES: Release[] = [
  { version: '1.16.0', date: '2026-12-28' },
  { version: '1.15.0', date: '2026-12-25' },
  { version: '1.14.0', date: '2026-12-12' },
  { version: '1.13.0', date: '2026-12-12' },
  { version: '1.12.0', date: '2026-12-11' },
  { version: '1.11.0', date: '2026-12-11' },
  { version: '1.10.1', date: '2026-12-01' },
  { version: '1.10.0', date: '2026-12-01' },
  { version: '1.9.0', date: '2026-12-01' },
  { version: '1.8.1', date: '2026-11-27' },
  { version: '1.8.0', date: '2026-11-27' },
  { version: '1.7.0', date: '2026-11-26' },
  { version: '1.6.0', date: '2026-11-22' },
  { version: '1.5.0', date: '2026-11-22' },
  { version: '1.4.0', date: '2026-11-19' },
  { version: '1.3.0', date: '2026-11-18' },
  { version: '1.2.0', date: '2026-11-18' },
  { version: '1.1.0', date: '2026-11-15' },
  { version: '1.0.0', date: '2026-11-11' },
]

/** The version this build is. */
export const APP_VERSION: ReleaseVersion = RELEASES[0].version

/** A version as it is shown: `v1.10.0`. */
export const versionLabel = (version: string): string => `v${version}`

/** A release's words in the page's language. */
export const releaseNotes = (version: ReleaseVersion): { title: string; items: string[] } => txt.releases.notes[version]

/**
 * Whether this device runs a newer version than the one the list was last opened on (`version.seen`, per device). A
 * device that never opened it has nothing new to be told: it remembers this version, and the mark shows after the
 * next update.
 */
export function hasUnseenVersion(): boolean {
  const seen = readPref<string | null>('version.seen', null)
  if (seen == null) {
    writePref('version.seen', APP_VERSION)
    return false
  }
  return seen !== APP_VERSION
}

/** The list was opened: this version is seen. */
export const markVersionSeen = (): void => writePref('version.seen', APP_VERSION)
