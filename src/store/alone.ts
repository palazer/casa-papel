import { sortRows } from '@/engine'
import { addMonths, isOldPocketShare, resolveRules, type ArchiveMemo, type Cell, type MonthKey, type Row, type Tables } from '@/model'

/** Whether a month holds an amount of its own: a typed zero and an emptied list hold none. */
const holdsAmount = (c: Cell): boolean => (c.mode === 'value' ? (c.value ?? 0) !== 0 : c.mode === 'items' && c.items.length > 0)

/** An archive that changed something beside the row: only "Restore" knows how to put that back (`planRestore`). */
const changedMore = (memo: ArchiveMemo | null | undefined): boolean =>
  !!memo && memo.schedules.length + memo.followers.length + memo.with.length + memo.sources.length > 0

/**
 * Whether a row can stand in `month` alone ("Show this row in the other months too", unticked): the month's amount is
 * its only one, and nothing else would change if the row were gone from the other months. So not a row that
 *
 * - has an amount in another month, or one here that runs on into the months after ("This and following months"),
 * - is on a schedule, carries a rule or follows another row,
 * - is needed elsewhere: a row follows it, takes a share of it or is deducted from it, or it fills a virtual account.
 *
 * A row that is archived already can be asked about only where it is archived from the month after and its archive
 * changed nothing else. The dialog asks this before it offers the box, and the save before it writes.
 */
export function canStandAlone(tables: Tables, rowId: string, month: MonthKey): boolean {
  const rows = tables.rows.filter((r) => !r.deletedAt)
  const row = rows.find((r) => r.id === rowId)
  const household = tables.household.find((h) => !h.deletedAt)
  if (!row || !household || row.kind === 'category-estimate' || row.kind === 'pool-allocation') return false
  if (row.archivedMonth && (row.archivedMonth !== addMonths(month, 1) || changedMore(row.archiveMemo))) return false
  if (tables.cells.some((c) => c.rowId === rowId && holdsAmount(c) && (c.month !== month || !c.once))) return false
  if (tables.recurringItems.some((s) => !s.deletedAt && s.rowId === rowId)) return false
  if (row.followsRowId || isOldPocketShare(row) || resolveRules(sortRows(rows, tables.categories), household.closingRule).byRow.has(rowId)) return false
  const needs = (r: Row) => r.followsRowId === rowId || r.deductedFromRowId === rowId || (r.rule === 'share-of-row' && r.ruleRowId === rowId)
  return !rows.some(needs) && !tables.pools.some((p) => !p.deletedAt && p.allocationRowId === rowId)
}
