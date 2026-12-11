/**
 * Installment plans: something paid in equal monthly payments (`Account.plan`, on a loan).
 *
 * The plan is what was agreed: so many payments of so much, the first in a month. What is still owed is the loan's
 * own figure, month by month; the plan only says how that began and how many payments are left of it.
 */
import { addMonths, compareMonths, monthDiff, type MonthKey } from './month'
import type { Money } from './money'
import type { Account, InstallmentPlan } from './schema'

/** More payments than this is a typing mistake: fifty years of months. */
export const MAX_INSTALLMENTS = 600

/** A loan's installment plan; no other kind of account has one, whatever it carried before its type was changed. */
export const planOf = (account: Pick<Account, 'type' | 'plan'>): InstallmentPlan | null => (account.type === 'loan' ? account.plan ?? null : null)

export type PlanFigure = 'payment' | 'count' | 'total'
export interface PlanFigures { payment: Money; count: number; total: Money }

/**
 * Any two of the three figures give the third. A total that does not divide evenly is paid in payments rounded up, so
 * the last one is the smaller: 1000.00 in 3 is 333.34, 333.34 and 333.32. Null while the two do not make a plan.
 */
export function solvePlan(known: Partial<PlanFigures>, missing: PlanFigure): PlanFigures | null {
  const ok = (x: number | undefined): x is number => x != null && Number.isFinite(x) && x > 0
  const { payment, count, total } = known
  let out: PlanFigures
  if (missing === 'total') {
    if (!ok(payment) || !ok(count)) return null
    out = { payment, count, total: payment * count }
  } else if (missing === 'payment') {
    if (!ok(total) || !ok(count)) return null
    out = { payment: Math.ceil(total / count), count, total }
  } else {
    if (!ok(total) || !ok(payment)) return null
    out = { payment, count: Math.ceil(total / payment), total }
  }
  if (!Number.isInteger(out.count) || out.count > MAX_INSTALLMENTS) return null
  // the payments have to reach the total, and the last one has to be needed for it
  if (out.payment * out.count < out.total || out.payment * (out.count - 1) >= out.total) return null
  return out
}

/** The month of the last payment. */
export const planLastMonth = (plan: InstallmentPlan): MonthKey => addMonths(plan.firstMonth, plan.count - 1)

export interface PlanStanding {
  /** Payments whose month is over by the start of the month asked for. */
  paid: number
  left: number
  /** What the payments still to come add up to. */
  owed: Money
  lastMonth: MonthKey
}

/** Where a plan stands at the start of `month`, when every payment before it was made. */
export function planStanding(plan: InstallmentPlan, month: MonthKey): PlanStanding {
  const paid = Math.min(plan.count, Math.max(0, monthDiff(plan.firstMonth, month)))
  return { paid, left: plan.count - paid, owed: Math.max(0, plan.total - paid * plan.payment), lastMonth: planLastMonth(plan) }
}

/** How many payments what is still owed takes: the loan's own figure decides, so a payment made early or skipped shows. */
export function paymentsLeft(plan: InstallmentPlan, owed: Money): number {
  if (owed <= 0 || plan.payment <= 0) return 0
  return Math.min(plan.count, Math.ceil(owed / plan.payment))
}

/** The month a plan's loan opens in: the first month that still has a payment to make, never before the household began. */
export function planOpens(plan: InstallmentPlan, today: MonthKey, householdStart: MonthKey): MonthKey {
  return [plan.firstMonth, today, householdStart].reduce((a, b) => (compareMonths(a, b) >= 0 ? a : b))
}
