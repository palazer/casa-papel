/**
 * Installment plans, and what happens when a loan is paid off.
 *
 * A plan is a loan that knows how it was agreed (`Account.plan`): adding one makes the loan, the row that pays it
 * and the monthly schedule that ends with the last payment, in one step. A loan that is paid off is asked about once,
 * on its line: taken off the list (archived with its payment rows from the month after its last payment) or kept.
 */
import { txt } from '@/i18n'
import {
  AccountSchema, ArchiveMemoSchema, InstallmentPlanSchema, RecurringItemSchema, addMonths, monthOfDate, newId, parseMonth, planLastMonth, planOpens, planStanding, solvePlan,
  type Account, type InstallmentPlan, type MonthKey, type RecurringItem, type Row, type Tables,
} from '@/model'
import { NO_QUESTION, type Mutation, type Store } from './store'
import { PAY_OFF, loadTables, rowOfKindMutations } from './actions'
import { newAccount, payOffRowsOf } from './householdActions'
import { applyMutations, planArchive } from './impact'
import { withPosts } from './recurring'

const now = () => Date.now()

export interface InstallmentInput {
  name: string
  payment: number
  count: number
  total: number
  /** The month of the first payment; it may be over. */
  firstMonth: MonthKey
  /** A category under Expenses for the payment row. */
  categoryId?: string | null
  /** While the household plans by day and method: what every payment carries. */
  payDay?: number | null
  methodId?: string | null
}

/**
 * What saving a plan makes, without writing it: the form shows the same figures before Save. The loan opens in the
 * first month that still has a payment (the current month for a plan that runs already), owing what the payments
 * from then on add up to: the months that are over are not touched. A plan with no payment left is refused.
 */
export function planInstallments(tables: Tables, input: InstallmentInput, today: MonthKey = monthOfDate()): { mutations: Mutation[]; account: Account; row: Row; schedule: RecurringItem } {
  const household = tables.household.find((h) => !h.deletedAt)
  if (!household) throw new Error(txt.errors.noHouseholdYet)
  const name = input.name.trim()
  if (!name) throw new Error(txt.errors.planNeedsName)
  // the three figures have to agree: asked of the same arithmetic the form fills the third with
  const figures = solvePlan({ payment: input.payment, count: input.count }, 'total')
  if (!figures || input.total > figures.total || input.total <= input.payment * (input.count - 1)) throw new Error(txt.errors.planFigures)
  const plan: InstallmentPlan = InstallmentPlanSchema.parse({ payment: input.payment, count: input.count, total: input.total, firstMonth: input.firstMonth })
  const opens = planOpens(plan, today, household.startMonth)
  const standing = planStanding(plan, opens)
  if (standing.left === 0) throw new Error(txt.errors.planAllPaid)
  const account = newAccount(tables, { name, type: 'loan', currency: household.baseCurrency, openingMonth: opens, openingBalance: standing.owed, tracked: true, plan })
  const category = input.categoryId ? tables.categories.find((c) => c.id === input.categoryId && !c.deletedAt && c.section === 'expense') : undefined
  const { row, mutations: rowMutations } = rowOfKindMutations(
    { ...tables, accounts: [...tables.accounts, account] },
    { ...PAY_OFF, name: '', categoryId: category?.id ?? null, accountId: account.id },
  )
  const ts = now()
  const schedule = RecurringItemSchema.parse({
    id: newId(), createdAt: ts, updatedAt: ts, name, rowId: row.id, amount: plan.payment, startMonth: opens, endMonth: planLastMonth(plan),
    cadence: { intervalMonths: 1, anchorMonth: parseMonth(opens).month },
    ...(household.payments ? { payDay: input.payDay ?? null, methodId: input.methodId ?? null } : {}),
  })
  const mutations = withPosts(tables, [{ op: 'put', table: 'accounts', record: account }, ...rowMutations, { op: 'put', table: 'recurringItems', record: schedule }], [row.id])
  return { mutations, account, row, schedule }
}

/** An installment plan: the loan, its payment row and the schedule, in one step that one undo takes back. */
export async function addInstallmentPlan(store: Store, input: InstallmentInput, today: MonthKey = monthOfDate()): Promise<{ account: Account; row: Row; schedule: RecurringItem }> {
  const { mutations, ...made } = planInstallments(await loadTables(store), input, today)
  await store.commit(mutations, NO_QUESTION)
  return made
}

const paidOffLoan = (tables: Tables, accountId: string): Account => {
  const account = tables.accounts.find((a) => a.id === accountId && !a.deletedAt)
  if (!account || account.type !== 'loan') throw new Error(txt.errors.onlyLoanPaidOff)
  return account
}

/**
 * "Take it off the list": the loan and the rows that pay it are archived from the month after its last payment, so
 * the months in which it ran keep it and the ones after no longer list it. The rows are noted on the loan, so
 * restoring the loan brings them back with it.
 */
export function planTakeOffList(tables: Tables, accountId: string, lastPayment: MonthKey, ts: number = now()): Mutation[] {
  const account = paidOffLoan(tables, accountId)
  if (account.archivedMonth) throw new Error(txt.errors.archived(account.name))
  const from = addMonths(lastPayment, 1)
  const rows = payOffRowsOf(tables.rows, account.id)
  const out: Mutation[] = []
  let work = tables
  const add = (ms: Mutation[]) => {
    out.push(...ms)
    work = applyMutations(work, ms)
  }
  for (const row of rows) add(planArchive(work, { kind: 'row', id: row.id }, from, ts))
  add(planArchive(work, { kind: 'account', id: account.id }, from, ts))
  const archived = work.accounts.find((a) => a.id === account.id)!
  const memo = archived.archiveMemo ?? ArchiveMemoSchema.parse({ month: from })
  add([{ op: 'put', table: 'accounts', record: AccountSchema.parse({ ...archived, archiveMemo: { ...memo, with: [...memo.with, ...rows.map((r) => ({ table: 'rows' as const, id: r.id, was: null }))] } }) }])
  return out
}

export async function takeOffList(store: Store, accountId: string, lastPayment: MonthKey): Promise<void> {
  await store.commit(planTakeOffList(await loadTables(store), accountId, lastPayment))
}

/** "Keep": the loan stays on the list at nothing owed, and its line stops asking. */
export async function keepPaidOff(store: Store, accountId: string): Promise<void> {
  const account = paidOffLoan(await loadTables(store), accountId)
  await store.commit([{ op: 'put', table: 'accounts', record: AccountSchema.parse({ ...account, keepPaidOff: true, updatedAt: now() }) }], NO_QUESTION)
}
