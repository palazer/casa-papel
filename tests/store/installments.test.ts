import { afterEach, describe, expect, it } from 'vitest'
import { buildStatement, computeEngine, type StatementLine } from '@/engine'
import { monthRange, newId, paymentsLeft, planStanding, solvePlan, type MonthKey } from '@/model'
import {
  CasaDb, Store, addAccountWithRow, addInstallmentPlan, defaultMonths, keepPaidOff, loadTables, quickCreateHousehold, restoreAccount, setCellValue, takeOffList,
} from '@/store'
import { restoreToday, setToday } from '../today'

async function fresh(startMonth: MonthKey = '2026-01') {
  const store = new Store(new CasaDb(`test-${newId()}`))
  await quickCreateHousehold(store, { name: 'T', baseCurrency: 'EUR', locale: 'en-IE', startMonth })
  return store
}

const walk = (lines: StatementLine[]): StatementLine[] => lines.flatMap((l) => [l, ...walk(l.children)])

/** The Statement of a month, read as the app does. */
async function statementOf(store: Store, month: MonthKey, today: MonthKey) {
  const tables = await loadTables(store)
  const household = tables.household[0]
  const months = defaultMonths(household, tables, today)
  const range = months.includes(month) ? months : monthRange(months[0], month)
  const statement = buildStatement(tables, computeEngine({ tables, months: range }), month, today)!
  const lines = walk([...statement.position.right.lines, ...statement.flow.right.lines])
  return { statement, lines, debt: (accountId: string) => lines.find((l) => l.id === `acc:${accountId}`) }
}

describe('an installment plan: any two of the three figures give the third', () => {
  it('payment and count give the total, total and count the payment, total and payment the count', () => {
    expect(solvePlan({ payment: 10000, count: 12 }, 'total')).toEqual({ payment: 10000, count: 12, total: 120000 })
    expect(solvePlan({ total: 120000, count: 12 }, 'payment')).toEqual({ payment: 10000, count: 12, total: 120000 })
    expect(solvePlan({ total: 120000, payment: 10000 }, 'count')).toEqual({ payment: 10000, count: 12, total: 120000 })
  })

  it('a total that does not divide evenly is paid in payments rounded up: the last one is the smaller', () => {
    expect(solvePlan({ total: 100000, count: 3 }, 'payment')).toEqual({ payment: 33334, count: 3, total: 100000 })
    expect(solvePlan({ total: 100000, payment: 30000 }, 'count')).toEqual({ payment: 30000, count: 4, total: 100000 })
  })

  it('two figures that make no plan give nothing', () => {
    expect(solvePlan({ payment: 10000 }, 'total')).toBeNull()
    expect(solvePlan({ payment: 0, count: 3 }, 'total')).toBeNull()
    expect(solvePlan({ total: 5, count: 10 }, 'payment')).toBeNull()
    expect(solvePlan({ total: 100000, payment: 1 }, 'count')).toBeNull()
  })

  it('where a plan stands at the start of a month, and how many payments what is owed takes', () => {
    const plan = { payment: 10000, count: 12, total: 120000, firstMonth: '2026-06' }
    expect(planStanding(plan, '2026-06')).toEqual({ paid: 0, left: 12, owed: 120000, lastMonth: '2027-05' })
    expect(planStanding(plan, '2026-12')).toEqual({ paid: 6, left: 6, owed: 60000, lastMonth: '2027-05' })
    expect(planStanding(plan, '2027-08')).toMatchObject({ paid: 12, left: 0, owed: 0 })
    expect(paymentsLeft(plan, 60000)).toBe(6)
    expect(paymentsLeft(plan, 55000)).toBe(6)
    expect(paymentsLeft(plan, 0)).toBe(0)
  })
})

describe('an installment plan in the household', () => {
  afterEach(restoreToday)

  it('a new plan is a loan with its payment row and a monthly schedule that ends with the last payment; one undo takes all of it back', async () => {
    setToday('2026-03-15')
    const store = await fresh()
    const { account, row, schedule } = await addInstallmentPlan(store, { name: 'Sofa', payment: 10000, count: 6, total: 60000, firstMonth: '2026-04' })
    expect(account).toMatchObject({ type: 'loan', tracked: true, openingMonth: '2026-04', openingBalance: 60000, plan: { payment: 10000, count: 6, total: 60000, firstMonth: '2026-04' } })
    expect(row).toMatchObject({ kind: 'debt-payment', section: 'expense', accountId: account.id })
    expect(schedule).toMatchObject({ rowId: row.id, amount: 10000, startMonth: '2026-04', endMonth: '2026-09' })

    const april = await statementOf(store, '2026-04', '2026-03')
    expect(april.debt(account.id)).toMatchObject({ amount: 50000, installments: { left: 5, of: 6 } })
    // under its own heading, which carries the sum and stands inside Debts
    const debts = april.statement.position.right.lines.find((l) => l.id === 'debts')!
    expect(debts.children.map((l) => l.id)).toEqual(['installments'])
    expect(debts.children[0]).toMatchObject({ kind: 'group', amount: 50000, change: -10000 })
    expect(debts.amount).toBe(50000)
    expect(april.lines.find((l) => l.rowId === row.id && l.kind === 'row')).toMatchObject({ amount: 10000 })

    const september = await statementOf(store, '2026-09', '2026-03')
    expect(september.debt(account.id)).toMatchObject({ amount: 0 })
    // nothing after the last payment, and nothing asked in a month that has not come
    expect(september.debt(account.id)!.paidOff).toBeUndefined()
    const october = await statementOf(store, '2026-10', '2026-03')
    expect(october.lines.find((l) => l.rowId === row.id && l.kind === 'row')?.amount ?? 0).toBe(0)

    await store.undo()
    const tables = await loadTables(store)
    expect(tables.accounts.filter((a) => !a.deletedAt)).toHaveLength(tables.accounts.filter((a) => !a.deletedAt && a.type !== 'loan').length)
    expect(tables.recurringItems.filter((r) => !r.deletedAt)).toHaveLength(0)
    expect(tables.cells.filter((c) => c.rowId === row.id && c.items.length)).toHaveLength(0)
  })

  it('a plan that runs already opens in the current month, owing what is left; the months that are over are not touched', async () => {
    setToday('2026-06-15')
    const store = await fresh()
    const { account, row, schedule } = await addInstallmentPlan(store, { name: 'Phone', payment: 5000, count: 12, total: 60000, firstMonth: '2026-02' })
    expect(account).toMatchObject({ openingMonth: '2026-06', openingBalance: 40000 })
    expect(schedule).toMatchObject({ startMonth: '2026-06', endMonth: '2027-01' })
    expect((await loadTables(store)).cells.filter((c) => c.rowId === row.id && c.month < '2026-06')).toHaveLength(0)
    expect((await statementOf(store, '2026-06', '2026-06')).debt(account.id)).toMatchObject({ amount: 35000, installments: { left: 7, of: 12 } })
  })

  it('a total that does not divide evenly: the last payment is the smaller one and brings the debt to nothing', async () => {
    setToday('2026-03-15')
    const store = await fresh()
    const { account, row } = await addInstallmentPlan(store, { name: 'Bike', payment: 33334, count: 3, total: 100000, firstMonth: '2026-03' })
    const may = await statementOf(store, '2026-05', '2026-03')
    expect(may.debt(account.id)).toMatchObject({ amount: 0 })
    expect(may.lines.find((l) => l.rowId === row.id && l.kind === 'row')).toMatchObject({ amount: 33332 })
  })

  it('a plan whose payments are all over is refused, and so are figures that do not fit', async () => {
    setToday('2026-06-15')
    const store = await fresh()
    await expect(addInstallmentPlan(store, { name: 'Old', payment: 5000, count: 3, total: 15000, firstMonth: '2026-02' })).rejects.toThrow(/over/)
    await expect(addInstallmentPlan(store, { name: 'Odd', payment: 5000, count: 3, total: 99000, firstMonth: '2026-06' })).rejects.toThrow(/fit/)
    await expect(addInstallmentPlan(store, { name: ' ', payment: 5000, count: 3, total: 15000, firstMonth: '2026-06' })).rejects.toThrow()
  })
})

describe('a loan that is paid off asks once what becomes of it', () => {
  afterEach(restoreToday)

  /** A plan of three payments from April; today is June, its last month. */
  async function paidOffPlan() {
    setToday('2026-04-15')
    const store = await fresh()
    const made = await addInstallmentPlan(store, { name: 'Sofa', payment: 10000, count: 3, total: 30000, firstMonth: '2026-04' })
    setToday('2026-06-15')
    return { store, ...made }
  }

  it('its line says the month of the last payment, from that month on and not before', async () => {
    const { store, account } = await paidOffPlan()
    expect((await statementOf(store, '2026-05', '2026-06')).debt(account.id)!.paidOff).toBeUndefined()
    expect((await statementOf(store, '2026-06', '2026-06')).debt(account.id)).toMatchObject({ amount: 0, paidOff: '2026-06' })
    // the month after has not come yet
    expect((await statementOf(store, '2026-07', '2026-06')).debt(account.id)!.paidOff).toBeUndefined()
    setToday('2026-08-15')
    expect((await statementOf(store, '2026-08', '2026-08')).debt(account.id)).toMatchObject({ paidOff: '2026-06' })
  })

  it('"Take it off the list" archives it and its payment row from the month after: the months it ran in keep it, and restoring brings both back', async () => {
    const { store, account, row } = await paidOffPlan()
    await takeOffList(store, account.id, '2026-06')
    let tables = await loadTables(store)
    expect(tables.accounts.find((a) => a.id === account.id)).toMatchObject({ archivedMonth: '2026-07' })
    expect(tables.rows.find((r) => r.id === row.id)).toMatchObject({ archivedMonth: '2026-07' })
    const june = await statementOf(store, '2026-06', '2026-06')
    expect(june.debt(account.id)).toMatchObject({ amount: 0, archived: true })
    expect(june.debt(account.id)!.paidOff).toBeUndefined()
    expect(june.lines.find((l) => l.rowId === row.id && l.kind === 'row')).toMatchObject({ amount: 10000 })
    const july = await statementOf(store, '2026-07', '2026-06')
    expect(july.debt(account.id)).toBeUndefined()
    expect(july.lines.find((l) => l.rowId === row.id)).toBeUndefined()

    const restored = await restoreAccount(store, account.id)
    expect(restored.back.join(' ')).toContain('Sofa')
    tables = await loadTables(store)
    expect(tables.accounts.find((a) => a.id === account.id)).toMatchObject({ archivedMonth: null })
    expect(tables.rows.find((r) => r.id === row.id)).toMatchObject({ archivedMonth: null })
    expect((await statementOf(store, '2026-06', '2026-06')).debt(account.id)).toMatchObject({ paidOff: '2026-06' })
  })

  it('taking it off is one step: one undo puts everything back', async () => {
    const { store, account, row } = await paidOffPlan()
    await takeOffList(store, account.id, '2026-06')
    await store.undo()
    const tables = await loadTables(store)
    expect(tables.accounts.find((a) => a.id === account.id)).toMatchObject({ archivedMonth: null })
    expect(tables.rows.find((r) => r.id === row.id)).toMatchObject({ archivedMonth: null })
  })

  it('"Keep" is remembered: the line stays at nothing owed and no longer asks', async () => {
    const { store, account } = await paidOffPlan()
    await keepPaidOff(store, account.id)
    const june = await statementOf(store, '2026-06', '2026-06')
    expect(june.debt(account.id)).toMatchObject({ amount: 0 })
    expect(june.debt(account.id)!.paidOff).toBeUndefined()
  })

  it('a loan without a plan asks the same; a card never does, and a loan nobody paid does not either', async () => {
    setToday('2026-06-15')
    const store = await fresh()
    const loan = await addAccountWithRow(store, { name: 'Car loan', type: 'loan', currency: 'EUR', openingMonth: '2026-01', openingBalance: 20000 }, { kind: 'pay-off' })
    const card = await addAccountWithRow(store, { name: 'Visa', type: 'credit-card', currency: 'EUR', openingMonth: '2026-01', openingBalance: 20000 }, { kind: 'pay-off' })
    const idle = await addAccountWithRow(store, { name: 'Nothing owed', type: 'loan', currency: 'EUR', openingMonth: '2026-01', openingBalance: 0 }, { kind: 'pay-off' })
    await setCellValue(store, loan.row.id, '2026-05', 20000, 'this-month')
    await setCellValue(store, card.row.id, '2026-05', 20000, 'this-month')
    const june = await statementOf(store, '2026-06', '2026-06')
    expect(june.debt(loan.account.id)).toMatchObject({ amount: 0, paidOff: '2026-05' })
    expect(june.debt(loan.account.id)!.installments).toBeUndefined()
    expect(june.debt(card.account.id)!.paidOff).toBeUndefined()
    expect(june.debt(idle.account.id)!.paidOff).toBeUndefined()
    await expect(takeOffList(store, card.account.id, '2026-05')).rejects.toThrow()
  })
})
