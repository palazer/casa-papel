import { APP_VERSION, RELEASES, releaseNotes, versionLabel } from '@/app/releases'
import { Chip } from '@/components/ui/chip'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { lang, txt } from '@/i18n'

const T = txt.releases

/** A release's day in the page's language: `1 Dec 2026`. */
const day = (date: string): string =>
  new Intl.DateTimeFormat(lang === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))

/**
 * "What's new" (DESIGN.md §14): every release, newest first, as its version and day, a title and a few lines. The one
 * this device runs carries a chip. Opened from the version (`VersionMark`).
 */
export function WhatsNewDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-lg" data-testid="whats-new">
        <DialogHeader>
          <DialogTitle>{T.title}</DialogTitle>
          <DialogDescription>{T.lead}</DialogDescription>
        </DialogHeader>
        <ol className="space-y-4">
          {RELEASES.map((r) => {
            const notes = releaseNotes(r.version)
            return (
              <li key={r.version} data-release={r.version}>
                <p className="flex flex-wrap items-center gap-x-2 text-xs leading-4 text-muted-foreground">
                  <span className="font-medium tabular-nums text-foreground">{versionLabel(r.version)}</span>
                  <span>{day(r.date)}</span>
                  {r.version === APP_VERSION && <Chip tone="emerald">{T.thisVersion}</Chip>}
                </p>
                <h3 className="mt-0.5 text-sm font-semibold leading-5">{notes.title}</h3>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs leading-5 text-muted-foreground">
                  {notes.items.map((line) => <li key={line}>{line}</li>)}
                </ul>
              </li>
            )
          })}
        </ol>
      </DialogContent>
    </Dialog>
  )
}
