import { useState } from 'react'
import { APP_VERSION, hasUnseenVersion, markVersionSeen, versionLabel } from '@/app/releases'
import { WhatsNewDialog } from '@/features/releases/WhatsNewDialog'
import { cn } from '@/lib/utils'
import { txt } from '@/i18n'

const T = txt.releases

/**
 * The app's version, and the way into "What's new" (DESIGN.md §14): a quiet button that reads `v1.10.0`. A lime dot
 * stands beside it while the app has updated itself since the list was last opened on this device. `named` puts the
 * app's name before the version (the line under the Settings pages on a phone); the rail shows the version alone.
 */
export function VersionMark({ named = false, className }: { named?: boolean; className?: string }) {
  const [open, setOpen] = useState(false)
  const [unseen, setUnseen] = useState(hasUnseenVersion)
  const show = () => {
    markVersionSeen()
    setUnseen(false)
    setOpen(true)
  }
  return (
    <>
      <button
        type="button" onClick={show} aria-label={T.open(versionLabel(APP_VERSION))} title={unseen ? T.updated : T.title} data-testid="version" data-unseen={unseen || undefined}
        className={cn('inline-flex items-center gap-1 rounded text-[10px] font-medium leading-4 tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
      >
        {named && <span>{txt.common.appName}</span>}
        <span>{versionLabel(APP_VERSION)}</span>
        {unseen && <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />}
      </button>
      {open && <WhatsNewDialog onClose={() => setOpen(false)} />}
    </>
  )
}
