/**
 * Rows that were estimates only by the old default, put right by the app itself (schema 24).
 *
 * Until schema 24 a new row was an estimate unless a suggestion said otherwise; since then every row is certain unless
 * it is tagged as an estimate. A household from before has no way to tell a row someone tagged from one that kept the
 * old default, so its rows that are estimates become certain from the current month on, once: the household carries
 * the mark that it ran (`Household.certainByDefault`), so a row tagged as an estimate afterwards stays one.
 */
import { cellKey } from '@/engine'
import { HouseholdSchema, RowSchema, compareMonths, monthOfDate, type MonthKey, type Tables } from '@/model'
import { engineFor } from './actions'
import { cellPut, writtenDown } from './cells'
import type { Mutation } from './store'

/** A record the app changed by itself keeps its stamp, plus one: it is no edit of anyone's, and must not overrule one made elsewhere since. */
const stamp = <T extends { updatedAt: number }>(record: T): T => ({ ...record, updatedAt: record.updatedAt + 1 })

/**
 * What the app does by itself once with a household from before schema 24 (`App.tsx`, after the first sync; the file
 * check). It asks nothing and leaves the months that are over as they are stored.
 *
 * - **A row whose default is an estimate** becomes certain, except an expense category's estimate, which is one by
 *   what it is. Its schedules follow it, as they have no certainty of their own yet.
 * - **From the current month on**, its items that are estimates and not done become certain.
 * - **A current month that carries an estimate on** from a month that is over gets that amount as its own, so it
 *   reads certain and hands that on; the month it came from keeps what it shows.
 * - **The household** gets the mark, in the same write.
 */
export function planCertainRows(tables: Tables, today: MonthKey = monthOfDate()): Mutation[] {
  const household = tables.household.find((h) => !h.deletedAt)
  if (!household || household.certainByDefault) return []
  const rows = tables.rows.filter((r) => !r.deletedAt && r.defaultStatus === 'projected' && r.kind !== 'category-estimate')
  const out: Mutation[] = []
  if (rows.length) {
    // read before anything changes: what the current month carries in, and how sure it is
    const engine = engineFor(tables, household, today)
    const ids = new Set(rows.map((r) => r.id))
    for (const r of rows) out.push({ op: 'put', table: 'rows', record: RowSchema.parse(stamp({ ...r, defaultStatus: 'committed' })) })
    for (const c of tables.cells) {
      if (!ids.has(c.rowId) || compareMonths(c.month, today) < 0) continue
      if (c.mode !== 'items' || !c.items.some((i) => i.status === 'projected')) continue
      const items = c.items.map((i) => (i.status === 'projected' ? { ...i, status: 'committed' as const } : i))
      out.push(cellPut(c, { rowId: c.rowId, month: c.month, items }, c.updatedAt + 1))
    }
    for (const r of rows) {
      const c = engine.cells[cellKey(r.id, today)]
      if (!c || c.source !== 'inherit' || c.status !== 'projected') continue
      const existing = tables.cells.find((x) => x.rowId === r.id && x.month === today)
      out.push(cellPut(existing, { rowId: r.id, month: today, ...writtenDown(c, r.defaultFundedBy, 'committed') }, (existing?.updatedAt ?? 0) + 1))
    }
  }
  out.push({ op: 'put', table: 'household', record: HouseholdSchema.parse(stamp({ ...household, certainByDefault: true })) })
  return out
}
