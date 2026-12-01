import type { CellItem, ItemStatus, RecurringItem, Row } from './schema'

/** How sure an amount is: an estimate ('projected') or certain ('committed'). */
export type Certainty = Row['defaultStatus']

/** How sure the items a schedule posts are: its own certainty where it has one, else the row's (schema 24). */
export const scheduleCertainty = (schedule: Pick<RecurringItem, 'status'> | null | undefined, row: Pick<Row, 'defaultStatus'>): Certainty =>
  schedule?.status ?? row.defaultStatus

/** How sure an item is, or was before it was ticked; `fallback` for one ticked before items remembered it. */
export const certaintyOf = (item: Pick<CellItem, 'status' | 'was'>, fallback: Certainty): Certainty =>
  item.status === 'done' ? item.was ?? fallback : item.status

/**
 * An item with another status. A tick keeps how sure the item was (`CellItem.was`); taking it off gives that back,
 * or `fallback` (its schedule's, or its row's) where the item does not know. Any other status stands as it is.
 */
export function withStatus(item: CellItem, status: ItemStatus | 'undone', fallback: Certainty): CellItem {
  const { was, ...rest } = item
  if (status === 'done') return item.status === 'done' ? item : { ...rest, status: 'done', was: item.status }
  if (status === 'undone') return item.status === 'done' ? { ...rest, status: was ?? fallback } : item
  return { ...rest, status }
}
