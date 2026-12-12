/**
 * "Paid by": which adult pays an amount that leaves.
 *
 * It is a mark, like the day and the method (rule W1): it moves no figure and says nothing about which account the
 * money comes out of ("Comes out of"). It is said in two places, the amount of one month and its row, and where
 * neither says it, the owner of the payment method counts ("Who pays with it"). The nearest place counts:
 *
 *   the amount's own "Paid by" → the owner of the method the amount names itself (its own, or its schedule's)
 *   → the row's "Paid by" → the owner of the row's usual method → the household
 *
 * `PAID_BY_HOUSEHOLD` is "Household" said outright, which stops the search; a method that is the household's says
 * nothing. A name that is no longer one of the household's adults counts as not said. While the household does not
 * plan by day and method, its methods are hidden and their owners do not count: only what "Paid by" says does.
 */
import { methodOf, payContext, usualMethod, type PayContext } from './payments'
import type { CellItem, Row, Tables } from './schema'

/** "Household", said outright on a row or an amount. */
export const PAID_BY_HOUSEHOLD = 'shared'

export interface PayerContext extends PayContext {
  /** The adults who can be named: not deleted. An archived adult still counts in the months they paid in. */
  adults: ReadonlySet<string>
}

export function payerContext(tables: Pick<Tables, 'paymentMethods' | 'recurringItems' | 'entities' | 'household'>): PayerContext {
  const adults = new Set(tables.entities.filter((e) => e.kind === 'adult' && !e.deletedAt).map((e) => e.id))
  // while the household does not plan by day and method, its methods are hidden and say nothing here either
  const planned = tables.household.some((h) => !h.deletedAt && h.payments)
  return planned ? { ...payContext(tables), adults } : { methods: new Map(), schedules: new Map(), adults }
}

/** Where the answer comes from: the amount, the method the amount names, the row, the row's usual method. */
export type PayerFrom = 'item' | 'item-method' | 'row' | 'row-method'

export interface Payer {
  /** The adult who pays; null is the household. */
  id: string | null
  /** null: nothing says who pays, so the household does. */
  from: PayerFrom | null
}

type ItemPayer = Pick<CellItem, 'date' | 'methodId' | 'recurringItemId' | 'paidBy'>
type RowPayer = Pick<Row, 'payDay' | 'payMethodId' | 'paidBy'>

/** What a "Paid by" says: an adult, the household (null), or nothing (undefined). */
function said(value: string | null | undefined, ctx: PayerContext): string | null | undefined {
  if (value == null) return undefined
  if (value === PAID_BY_HOUSEHOLD) return null
  return ctx.adults.has(value) ? value : undefined
}

/** Who pays an amount. `item` is null for a month that is one typed amount. */
export function payerOf(item: ItemPayer | null, row: RowPayer, ctx: PayerContext): Payer {
  const own = said(item?.paidBy, ctx)
  if (own !== undefined) return { id: own, from: 'item' }
  // the method the amount names for itself: with the row left out, `methodOf` gives the item's own or its schedule's
  const named = said(item ? methodOf(item, { payDay: null, payMethodId: null }, ctx)?.ownerEntityId : null, ctx)
  if (named != null) return { id: named, from: 'item-method' }
  return rowPayer(row, ctx)
}

/** Who pays a row's amounts where an amount says nothing of its own: what an item follows. */
export function rowPayer(row: RowPayer, ctx: PayerContext): Payer {
  const usual = said(row.paidBy, ctx)
  if (usual !== undefined) return { id: usual, from: 'row' }
  const owner = said(usualMethod(row, ctx)?.ownerEntityId, ctx)
  if (owner != null) return { id: owner, from: 'row-method' }
  return { id: null, from: null }
}
