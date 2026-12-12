import { describe, expect, it } from 'vitest'
import { buildPayments, computeEngine, computePersonBudgets } from '@/engine'
import { PAID_BY_HOUSEHOLD, monthRange, newId, payerContext, payerOf, rowPayer, type CellItem, type Tables } from '@/model'
import {
  CasaDb, Store, addEntity, addPaymentMethod, addRecurringItem, addRow, addRowOfKind, loadTables, postRecurring, quickCreateHousehold, removeEntity, setCellItems, setCellValue, setPaidBy,
  setPaymentOf, setPaymentsOn, setRowScope, setUsualPayment,
} from '@/store'

const M = '2026-03'
const months = monthRange('2026-01', '2026-06')

async function fresh() {
  const store = new Store(new CasaDb(`test-${newId()}`))
  await quickCreateHousehold(store, { name: 'T', baseCurrency: 'EUR', locale: 'en-IE', startMonth: '2026-01' })
  const sam = await addEntity(store, { kind: 'adult', name: 'Sam' })
  const alex = await addEntity(store, { kind: 'adult', name: 'Alex' })
  return { store, sam, alex }
}

const item = (over: Partial<CellItem> & { amount: number }): CellItem => ({
  id: newId(), label: '', status: 'committed', fundedBy: 'cash', date: null, note: null, recurringItemId: null, kind: 'normal', skipped: false, ...over,
})
const figures = (t: Tables) => {
  const e = computeEngine({ tables: t, months })
  return { totals: e.totals, accounts: e.accounts, main: e.main }
}
const rowOf = (t: Tables, id: string) => t.rows.find((r) => r.id === id)!
const itemsOf = (t: Tables, rowId: string, month = M) => t.cells.find((c) => c.rowId === rowId && c.month === month)?.items ?? []
const people = async (store: Store) => {
  const tables = await loadTables(store)
  return computePersonBudgets(tables, computeEngine({ tables, months }), M)
}

describe('"Paid by": who pays an amount', () => {
  it('the nearest place counts: the amount, the method it names, the row, the row\'s usual method, else the household', async () => {
    const { store, sam, alex } = await fresh()
    await setPaymentsOn(store, true)
    const samsCard = await addPaymentMethod(store, { name: 'Sam\'s card', kind: 'debit-card', ownerEntityId: sam.id })
    const alexPay = await addPaymentMethod(store, { name: 'Alex PayPal', kind: 'wallet', ownerEntityId: alex.id })
    const joint = await addPaymentMethod(store, { name: 'Joint debit', kind: 'direct-debit' })
    const rent = await addRow(store, { name: 'Rent', section: 'expense' })
    const read = async (it: Partial<CellItem> | null = null) => {
      const t = await loadTables(store)
      return payerOf(it ? item({ amount: 1, ...it }) : null, rowOf(t, rent.id), payerContext(t))
    }
    // nothing says it: the household
    expect(await read()).toEqual({ id: null, from: null })
    // the row's usual method is Sam's
    await setUsualPayment(store, rent.id, { payDay: 1, payMethodId: samsCard.id })
    expect(await read()).toEqual({ id: sam.id, from: 'row-method' })
    // the row says Alex: that is nearer than its method
    await setPaidBy(store, { level: 'row', rowId: rent.id }, alex.id)
    expect(await read()).toEqual({ id: alex.id, from: 'row' })
    // an amount paid with Sam's card says Sam, whatever the row says; a method of the household says nothing
    expect(await read({ methodId: samsCard.id })).toEqual({ id: sam.id, from: 'item-method' })
    expect(await read({ methodId: joint.id })).toEqual({ id: alex.id, from: 'row' })
    // the amount's own answer is the nearest, also "Household" said outright
    expect(await read({ methodId: samsCard.id, paidBy: alex.id })).toEqual({ id: alex.id, from: 'item' })
    expect(await read({ methodId: alexPay.id, paidBy: PAID_BY_HOUSEHOLD })).toEqual({ id: null, from: 'item' })
    // "Household" on the row overrules its method
    await setPaidBy(store, { level: 'row', rowId: rent.id }, PAID_BY_HOUSEHOLD)
    expect(await read()).toEqual({ id: null, from: 'row' })
    // taken away again, the method counts
    await setPaidBy(store, { level: 'row', rowId: rent.id }, null)
    expect(await read()).toEqual({ id: sam.id, from: 'row-method' })
    // planning by day and method switched off: the methods are hidden, and whose they are no longer counts
    await setPaymentsOn(store, false)
    expect(await read()).toEqual({ id: null, from: null })
    expect(await read({ methodId: alexPay.id })).toEqual({ id: null, from: null })
    expect(await read({ paidBy: alex.id })).toEqual({ id: alex.id, from: 'item' })
  })

  it('it moves no figure, is refused for income and for somebody who is no adult, and a removed adult stops counting', async () => {
    const { store, sam, alex } = await fresh()
    const rent = await addRow(store, { name: 'Rent', section: 'expense' })
    const salary = await addRow(store, { name: 'Salary', section: 'income' })
    const child = await addEntity(store, { kind: 'child', name: 'Robin' })
    await setCellValue(store, rent.id, M, 1650_00, 'from-now-on')
    await setCellValue(store, salary.id, M, 4000_00, 'from-now-on')
    const before = figures(await loadTables(store))
    await setPaidBy(store, { level: 'row', rowId: rent.id }, sam.id)
    expect(figures(await loadTables(store))).toEqual(before)
    await expect(setPaidBy(store, { level: 'row', rowId: salary.id }, sam.id)).rejects.toThrow(/not money that leaves/)
    await expect(setPaidBy(store, { level: 'row', rowId: rent.id }, child.id)).rejects.toThrow(/adult/)
    // the adult is gone: the row keeps the name, and it counts as not said
    await setPaidBy(store, { level: 'row', rowId: rent.id }, alex.id)
    await removeEntity(store, alex.id)
    const t = await loadTables(store)
    expect(rowOf(t, rent.id).paidBy).toBe(alex.id)
    expect(rowPayer(rowOf(t, rent.id), payerContext(t))).toEqual({ id: null, from: null })
  })

  it('one amount of a month can name someone else, keeps it when its schedule lands again, and gives it up when the row is said from that amount', async () => {
    const { store, sam, alex } = await fresh()
    const vet = await addRow(store, { name: 'Vet', section: 'expense' })
    await addRecurringItem(store, { name: 'Check-up', rowId: vet.id, amount: 80_00, startMonth: '2026-01', cadence: { intervalMonths: 1, anchorMonth: 1 } })
    await postRecurring(store, months)
    await setPaidBy(store, { level: 'row', rowId: vet.id }, sam.id)
    const [march] = itemsOf(await loadTables(store), vet.id)
    await setPaidBy(store, { level: 'item', rowId: vet.id, month: M, itemId: march.id }, alex.id)
    await postRecurring(store, months)
    let t = await loadTables(store)
    expect(itemsOf(t, vet.id)[0].paidBy).toBe(alex.id)
    expect(itemsOf(t, vet.id, '2026-04')[0].paidBy ?? null).toBeNull()
    // said for the row from that amount: the amount follows its row again
    await setPaidBy(store, { level: 'row', rowId: vet.id, month: M, itemId: march.id }, PAID_BY_HOUSEHOLD)
    t = await loadTables(store)
    expect(rowOf(t, vet.id).paidBy).toBe(PAID_BY_HOUSEHOLD)
    expect(itemsOf(t, vet.id)[0].paidBy ?? null).toBeNull()
  })
})

describe('"Per person": what each adult pays', () => {
  it('"Pays" is what an adult pays beyond their own spending and pocket money, counted per amount; "Left after paying" is what remains', async () => {
    const { store, sam, alex } = await fresh()
    const salarySam = await addRow(store, { name: 'Sam – Salary', section: 'income' })
    const salaryAlex = await addRow(store, { name: 'Alex – Salary', section: 'income' })
    await setRowScope(store, salarySam.id, sam.id)
    await setRowScope(store, salaryAlex.id, alex.id)
    await setCellValue(store, salarySam.id, M, 4000_00, 'from-now-on')
    await setCellValue(store, salaryAlex.id, M, 3000_00, 'from-now-on')
    const rent = await addRow(store, { name: 'Rent', section: 'expense' })
    const groceries = await addRow(store, { name: 'Groceries', section: 'expense' })
    const phone = await addRow(store, { name: 'Sam – Phone', section: 'expense' })
    const nobody = await addRow(store, { name: 'Insurance', section: 'expense' })
    await setRowScope(store, phone.id, sam.id)
    await setCellValue(store, rent.id, M, 1600_00, 'from-now-on')
    await setCellValue(store, phone.id, M, 40_00, 'from-now-on')
    await setCellValue(store, nobody.id, M, 90_00, 'from-now-on')
    await setCellItems(store, groceries.id, M, [item({ label: 'Market', amount: 300_00 }), item({ label: 'Butcher', amount: 100_00 })], 'this-month')
    const pocket = await addRowOfKind(store, { section: 'transfer', kind: 'pocket-money', name: 'Alex – Pocket', categoryId: null, adultId: alex.id })
    await setCellValue(store, pocket.id, M, 200_00, 'from-now-on')

    // before anything is said nobody pays anything
    expect((await people(store)).map((p) => [p.pays, p.left])).toEqual([[0, 3960_00], [0, 2800_00]])

    await setPaidBy(store, { level: 'row', rowId: rent.id }, sam.id)
    await setPaidBy(store, { level: 'row', rowId: groceries.id }, alex.id)
    // one amount of the groceries is Sam's this month
    const butcher = itemsOf(await loadTables(store), groceries.id).find((i) => i.label === 'Butcher')!
    await setPaidBy(store, { level: 'item', rowId: groceries.id, month: M, itemId: butcher.id }, sam.id)
    // their own rows and pocket money are counted above already: saying who pays them changes nothing
    await setPaidBy(store, { level: 'row', rowId: phone.id }, sam.id)
    await setPaidBy(store, { level: 'row', rowId: pocket.id }, alex.id)
    const [s, a] = await people(store)
    expect(s).toMatchObject({ income: 4000_00, ownSpend: 40_00, contribution: 3960_00, pays: 1700_00, left: 2260_00 })
    expect(a).toMatchObject({ income: 3000_00, pocket: 200_00, contribution: 2800_00, pays: 300_00, left: 2500_00 })

    // Alex pays Sam's phone: that is not Alex's own, so it counts as paid by Alex
    await setPaidBy(store, { level: 'row', rowId: phone.id }, alex.id)
    expect((await people(store)).map((p) => p.pays)).toEqual([1700_00, 340_00])
  })

  it('the Calendar\'s sums by person give the same answer: "Paid by" before the method\'s owner', async () => {
    const { store, sam, alex } = await fresh()
    await setPaymentsOn(store, true)
    const samsCard = await addPaymentMethod(store, { name: 'Sam\'s card', kind: 'debit-card', ownerEntityId: sam.id })
    const rent = await addRow(store, { name: 'Rent', section: 'expense' })
    const power = await addRow(store, { name: 'Power', section: 'expense' })
    await setCellValue(store, rent.id, M, 1600_00, 'from-now-on')
    await setCellValue(store, power.id, M, 90_00, 'from-now-on')
    await setUsualPayment(store, rent.id, { payDay: 1, payMethodId: samsCard.id })
    await setUsualPayment(store, power.id, { payDay: 5, payMethodId: samsCard.id })
    const byPerson = async () => {
      const tables = await loadTables(store)
      return buildPayments(tables, computeEngine({ tables, months }), M, `${M}-10`)!.people.map((p) => [p.label, p.total])
    }
    expect(await byPerson()).toEqual([['Sam', 1690_00]])
    // the Calendar's dialog says Alex pays the rent: one save with the day and the method, one undo
    await setPaymentOf(store, { level: 'row', rowId: rent.id }, { day: 1, methodId: samsCard.id, paidBy: alex.id })
    expect(await byPerson()).toEqual([['Sam', 90_00], ['Alex', 1600_00]])
    await store.undo()
    expect(await byPerson()).toEqual([['Sam', 1690_00]])
  })
})
