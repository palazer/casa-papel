/**
 * Per person: what each adult brings in, spends on themselves and takes as pocket money, and what that leaves for the
 * household. A row counts for an adult when it belongs to them ("Belongs to…"); everything else is the household's.
 */
import type { Entity, Money, MonthKey, Row, Tables } from '@/model'
import { buildPayments } from './payments'
import { cellKey, type EngineOutput } from './types'

export interface PersonBudget {
  entityId: string
  name: string
  income: Money
  /** Expense rows that are this person's own. */
  ownSpend: Money
  pocket: Money
  /** income − own spend − pocket: what this person leaves for the household. */
  contribution: Money
  /**
   * What this person pays under "Money out" ("Paid by") beyond their own spending and their pocket money, which are
   * taken off above: the household's costs they carry, and what they pay for someone else.
   */
  pays: Money
  /** contribution − pays: what is left with this person once they have paid. */
  left: Money
}

const sortEntities = (list: Entity[]) => [...list].sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0))

function liveAdults(tables: Tables, month: MonthKey): Entity[] {
  return sortEntities(tables.entities.filter((e) => e.kind === 'adult' && !e.deletedAt && !(e.archivedMonth && e.archivedMonth <= month)))
}

/** Rows taken out of an income row that is live this month: already inside that row's net, so never own spending. */
function deductionTest(rows: Row[]): (r: Row) => boolean {
  const incomeIds = new Set(rows.filter((r) => r.section === 'income').map((r) => r.id))
  return (r) => r.section === 'expense' && r.deductedFromRowId != null && incomeIds.has(r.deductedFromRowId)
}

export function computePersonBudgets(tables: Tables, out: EngineOutput, month: MonthKey): PersonBudget[] {
  const adults = liveAdults(tables, month)
  const rows = out.rows.filter((r) => !(r.archivedMonth && r.archivedMonth <= month))
  const isDeduction = deductionTest(rows)
  // Who pays what: every amount of "Money out" with the adult who pays it, as the Calendar lists them, so one amount
  // of a month that names someone else lands with them. Left out: what is counted for the payer above already (their
  // own expense rows, their pocket money), and a deduction, which never left anyone's hands.
  const paid = new Map<string, Money>()
  const byId = new Map(rows.map((r) => [r.id, r]))
  for (const p of buildPayments(tables, out, month, `${month}-01`)?.payments ?? []) {
    if (p.direction !== 'out' || p.ownerId == null) continue
    const r = byId.get(p.rowId)
    if (!r || isDeduction(r)) continue
    if (r.scope === p.ownerId && (r.section === 'expense' || r.kind === 'pocket-money')) continue
    paid.set(p.ownerId, (paid.get(p.ownerId) ?? 0) + p.amount)
  }
  return adults.map((a) => {
    let income = 0
    let ownSpend = 0
    let pocket = 0
    for (const r of rows) {
      if (r.scope !== a.id) continue
      const c = out.cells[cellKey(r.id, month)]
      if (!c || c.source === 'archived') continue
      if (r.section === 'income') income += c.netBase
      else if (r.kind === 'pocket-money') pocket += c.valueBase
      else if (r.section === 'expense' && !isDeduction(r)) ownSpend += c.valueBase
    }
    const contribution = income - ownSpend - pocket
    const pays = paid.get(a.id) ?? 0
    return { entityId: a.id, name: a.name, income, ownSpend, pocket, contribution, pays, left: contribution - pays }
  })
}
