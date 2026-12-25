import { MoreHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { txt } from '@/i18n'

const T = txt.statement.accountMenu

/**
 * What can be done to an account, a card, a loan or a virtual account from its line on the Statement (DESIGN.md §7):
 * edit it (its dialog), and archive or delete it. The same shape as a row's and a category's menu, so every "…" on
 * the page opens a menu.
 */
export function AccountMenu({ what, name, onEdit, onRemove, removeLabel, triggerClassName }: {
  /** What the line is, for the menu's name: "Account menu for Savings", "Virtual account menu for Travel". */
  what: string
  name: string
  onEdit: () => void
  onRemove: () => void
  /** "Archive or delete…", or "Delete" while the household is being set up. */
  removeLabel: string
  triggerClassName?: string
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className={triggerClassName ?? 'size-6'} aria-label={T.menuFor(what, name)} />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-max">
        <DropdownMenuItem onClick={onEdit}>{txt.common.editMore}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onRemove}>{removeLabel}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
