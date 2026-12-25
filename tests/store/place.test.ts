import { describe, expect, it } from 'vitest'
import { buildStatement, computeEngine } from '@/engine'
import { monthRange, newId, type Row } from '@/model'
import {
  CasaDb, Store, addAccount, addCategory, addPool, addRow, categoryBeside, deleteCategory, loadTables, placeAccount, placeCategory, placePool, placeRow, quickCreateHousehold, setCategoryEstimate, setCellValue, setRowCategory,
  updateAccount, updateHousehold, updateRow,
} from '@/store'

const months = monthRange('2026-01', '2026-12')

async function fresh() {
  const store = new Store(new CasaDb(`test-${newId()}`))
  await quickCreateHousehold(store, { name: 'T', baseCurrency: 'EUR', locale: 'en-IE', startMonth: '2026-01' })
  const make = (name: string, type: 'savings' | 'investment' | 'loan') => addAccount(store, { name, type, currency: 'EUR', openingMonth: '2026-01', openingBalance: 100000 })
  return { store, make }
}

const engineOf = async (store: Store) => computeEngine({ tables: await loadTables(store), months })
/** The rows of a section in display order: by category, then by their own place. */
const rowsOf = async (store: Store, section: Row['section'] = 'expense') => (await engineOf(store)).rows.filter((r) => r.section === section).map((r) => r.name)
const rowNamed = async (store: Store, name: string) => (await loadTables(store)).rows.find((r) => r.name === name && !r.deletedAt)!

/** The accounts under one heading of the Statement's lower half, by name, in the order shown. */
async function shown(store: Store, heading: string): Promise<Array<{ id: string; name: string }>> {
  const tables = await loadTables(store)
  const s = buildStatement(tables, computeEngine({ tables, months }), '2026-01')!
  const line = [...s.position.left.lines, ...s.position.right.lines].find((l) => l.id === heading)
  return (line?.children ?? []).filter((c) => c.accountId).map((c) => ({ id: c.accountId!, name: c.label }))
}
const names = (list: Array<{ name: string }>) => list.map((x) => x.name)

/** Rent and Water under Housing, Food and Sweets under Living, Fun empty, and Rest without a category. */
async function household() {
  const { store, make } = await fresh()
  for (const name of ['Rent', 'Groceries', 'Other']) await updateRow(store, (await rowNamed(store, name)).id, { deletedAt: 1 })
  const housing = await addCategory(store, { name: 'Housing', section: 'expense' })
  const living = await addCategory(store, { name: 'Living', section: 'expense' })
  const fun = await addCategory(store, { name: 'Fun', section: 'expense' })
  const row = (name: string, categoryId: string | null) => addRow(store, { name, section: 'expense', categoryId })
  const rent = await row('Rent', housing.id)
  const water = await row('Water', housing.id)
  const food = await row('Food', living.id)
  const sweets = await row('Sweets', living.id)
  const rest = await row('Rest', null)
  let amount = 10000
  for (const r of [rent, water, food, sweets, rest]) await setCellValue(store, r.id, '2026-01', amount += 1111)
  return { store, make, housing, living, fun, rent, water, food, sweets, rest }
}

describe('a row put in another place', () => {
  it('first, in the middle and last among the rows of its category; one undo puts it back', async () => {
    const { store, housing, rent, water } = await household()
    const gas = await addRow(store, { name: 'Gas', section: 'expense', categoryId: housing.id })
    expect((await rowsOf(store)).slice(0, 3)).toEqual(['Rent', 'Water', 'Gas'])
    await placeRow(store, gas.id, [gas.id, rent.id, water.id])
    expect((await rowsOf(store)).slice(0, 3)).toEqual(['Gas', 'Rent', 'Water'])
    await placeRow(store, gas.id, [rent.id, gas.id, water.id])
    expect((await rowsOf(store)).slice(0, 3)).toEqual(['Rent', 'Gas', 'Water'])
    await placeRow(store, rent.id, [gas.id, water.id, rent.id])
    expect((await rowsOf(store)).slice(0, 3)).toEqual(['Gas', 'Water', 'Rent'])
    await store.undo()
    expect((await rowsOf(store)).slice(0, 3)).toEqual(['Rent', 'Gas', 'Water'])
  })

  it('where it stands already nothing is written', async () => {
    const { store, rent, water } = await household()
    const before = JSON.stringify((await loadTables(store)).rows)
    await placeRow(store, water.id, [rent.id, water.id])
    await placeRow(store, rent.id, [rent.id]) // the only one on screen
    expect(JSON.stringify((await loadTables(store)).rows)).toBe(before)
  })

  it('goes to another category at the very place it was dropped, into an empty one, and to none; the month keeps its figures', async () => {
    const { store, housing, living, fun, rent, water, food, sweets, rest } = await household()
    const totals = JSON.stringify((await engineOf(store)).totals)
    await placeRow(store, food.id, [rent.id, food.id, water.id], housing.id)
    expect(await rowsOf(store)).toEqual(['Rent', 'Food', 'Water', 'Sweets', 'Rest'])
    await store.undo() // category and place are one step
    expect(await rowsOf(store)).toEqual(['Rent', 'Water', 'Food', 'Sweets', 'Rest'])
    expect((await rowNamed(store, 'Food')).categoryId).toBe(living.id)

    await placeRow(store, sweets.id, [sweets.id], fun.id)
    expect((await rowNamed(store, 'Sweets')).categoryId).toBe(fun.id)
    await placeRow(store, rent.id, [rent.id, rest.id], null)
    expect((await rowNamed(store, 'Rent')).categoryId).toBeNull()
    expect(await rowsOf(store)).toEqual(['Water', 'Food', 'Sweets', 'Rent', 'Rest'])
    // onto a folded category, whose rows are not on screen: at its end
    await placeRow(store, rest.id, [rest.id], housing.id)
    expect(await rowsOf(store)).toEqual(['Water', 'Rest', 'Food', 'Sweets', 'Rent'])
    expect(JSON.stringify((await engineOf(store)).totals)).toBe(totals)
  })

  it('refuses a category of another section or one that is gone, and a category\'s estimate', async () => {
    const { store, living, fun, food } = await household()
    const pay = await addCategory(store, { name: 'Pay', section: 'income' })
    await expect(placeRow(store, food.id, [food.id], pay.id)).rejects.toThrow(/Pay/)
    await deleteCategory(store, fun.id)
    await expect(placeRow(store, food.id, [food.id], fun.id)).rejects.toThrow()
    const estimate = await setCategoryEstimate(store, living.id, '2026-01', 50000)
    await expect(placeRow(store, estimate.id, [estimate.id], null)).rejects.toThrow()
    expect((await rowNamed(store, 'Food')).categoryId).toBe(living.id)
  })

  it('goes right under the line above it when rows that are not on screen stand in between', async () => {
    const { store, housing, rent, water } = await household()
    const hidden = await addRow(store, { name: 'Hidden', section: 'expense', categoryId: housing.id }, rent.id)
    const gas = await addRow(store, { name: 'Gas', section: 'expense', categoryId: housing.id })
    expect((await rowsOf(store)).slice(0, 4)).toEqual(['Rent', 'Hidden', 'Water', 'Gas'])
    await placeRow(store, gas.id, [rent.id, gas.id, water.id])
    expect((await rowsOf(store)).slice(0, 4)).toEqual(['Rent', 'Gas', 'Hidden', 'Water'])
    // last on screen, with a hidden row after it: the two never get the same place
    await placeRow(store, water.id, [water.id, rent.id, gas.id])
    await placeRow(store, water.id, [rent.id, gas.id, water.id])
    expect((await rowsOf(store)).slice(0, 4)).toEqual(['Rent', 'Gas', 'Water', 'Hidden'])
    const orders = (await loadTables(store)).rows.filter((r) => [rent.id, hidden.id, water.id, gas.id].includes(r.id)).map((r) => r.order)
    expect(new Set(orders).size).toBe(4)
  })

  it('rows whose places are the same get places of their own, also when the row comes from another category', async () => {
    const { store, housing, rent, water, food } = await household()
    for (const r of [rent, water, food]) await updateRow(store, r.id, { order: 'a0' })
    await placeRow(store, food.id, [rent.id, food.id, water.id], housing.id)
    expect((await rowNamed(store, 'Food')).categoryId).toBe(housing.id)
    expect((await rowsOf(store)).slice(0, 3)).toEqual(['Rent', 'Food', 'Water'])
  })

  it('a row of "From what is left" moves among the lines on screen, whatever other transfers stand in between', async () => {
    const { store, make } = await fresh()
    const fund = await make('Fund', 'investment')
    const toFund = await addRow(store, { name: 'To Fund', section: 'transfer', kind: 'to-investment', accountId: fund.id })
    const out = await addRow(store, { name: 'From Fund', section: 'transfer', kind: 'from-investment', accountId: fund.id }, (await rowNamed(store, 'To savings')).id)
    expect(await rowsOf(store, 'transfer')).toEqual(['To savings', 'From Fund', 'To Fund'])
    const savings = await rowNamed(store, 'To savings')
    // one press used to swap it with the row that stands under "From accounts", and nothing seemed to happen
    await placeRow(store, toFund.id, [toFund.id, savings.id])
    expect(await rowsOf(store, 'transfer')).toEqual(['To Fund', 'To savings', 'From Fund'])
    expect(out.name).toBe('From Fund')
  })

  it('pocket money stands where it is put among what is shared out of the rest, and no figure follows', async () => {
    const { store, make } = await fresh()
    await updateHousehold(store, { closingRule: 'leftover-plug' })
    const fund = await make('Fund', 'investment')
    const toFund = await addRow(store, { name: 'To Fund', section: 'transfer', kind: 'to-investment', accountId: fund.id })
    const pocket = await addRow(store, { name: 'Pocket', section: 'transfer', kind: 'pocket-money' })
    await setCellValue(store, (await rowNamed(store, 'Salary')).id, '2026-01', 100000)
    await setCellValue(store, toFund.id, '2026-01', 20000)
    await setCellValue(store, pocket.id, '2026-01', 5000)
    const savings = await rowNamed(store, 'To savings')
    await setCellValue(store, savings.id, '2026-01', 1000)
    const group = async () => {
      const tables = await loadTables(store)
      const s = buildStatement(tables, computeEngine({ tables, months }), '2026-01')!
      return s.flow.right.lines.find((l) => l.id === 'set-aside')!
    }
    const before = await group()
    // the line that closes the month is no row and stays last
    expect(before.children.map((l) => l.label)).toEqual(['To savings', 'To Fund', 'Pocket', 'Leftover'])
    await placeRow(store, pocket.id, [savings.id, pocket.id, toFund.id])
    const after = await group()
    expect(after.children.map((l) => l.label)).toEqual(['To savings', 'Pocket', 'To Fund', 'Leftover'])
    expect(after.amount).toBe(before.amount)
  })

  it('in a list that shows rows of several categories, it joins the category it is put into, and keeps its own beside it', async () => {
    const { store, housing, living, rent, water, food, sweets, rest } = await household()
    const tables = await loadTables(store)
    expect(categoryBeside(tables, water.id, [rent.id, water.id, food.id])).toBe(housing.id)
    expect(categoryBeside(tables, water.id, [rent.id, food.id, water.id, sweets.id])).toBe(living.id)
    expect(categoryBeside(tables, water.id, [water.id, food.id])).toBe(living.id)
    expect(categoryBeside(tables, water.id, [food.id, rest.id, water.id])).toBeNull()
    expect(categoryBeside(tables, water.id, [water.id])).toBe(housing.id)
  })

  it('a row whose category is gone sorts with those that have none, and moves among them', async () => {
    const { store, fun, food, rest } = await household()
    await setRowCategory(store, food.id, fun.id)
    await deleteCategory(store, fun.id)
    await placeRow(store, rest.id, [rest.id, food.id])
    expect((await rowsOf(store)).slice(-2)).toEqual(['Rest', 'Food'])
  })
})

describe('a category put in another place', () => {
  it('takes its rows with it', async () => {
    const { store, housing, living, fun } = await household()
    await placeCategory(store, living.id, [living.id, housing.id, fun.id])
    expect(await rowsOf(store)).toEqual(['Food', 'Sweets', 'Rent', 'Water', 'Rest'])
    await store.undo()
    expect(await rowsOf(store)).toEqual(['Rent', 'Water', 'Food', 'Sweets', 'Rest'])
  })
})

describe('an account put in another place on the Statement', () => {
  it('moves among those under the same heading, writes nothing where it stands already, and one undo puts it back', async () => {
    const { store, make } = await fresh()
    const a = await make('Instant', 'savings')
    const fund = await make('Fund', 'investment')
    const b = await make('Rainy day', 'savings')
    const c = await make('Holiday', 'savings')
    // the household starts with one savings account of its own
    const start = await shown(store, 'savings-accounts')
    expect(names(start)).toEqual(['Savings', 'Instant', 'Rainy day', 'Holiday'])
    const first = start[0].id

    await placeAccount(store, c.id, [first, a.id, c.id, b.id])
    expect(names(await shown(store, 'savings-accounts'))).toEqual(['Savings', 'Instant', 'Holiday', 'Rainy day'])
    await placeAccount(store, a.id, [a.id, first, c.id, b.id])
    expect(names(await shown(store, 'savings-accounts'))).toEqual(['Instant', 'Savings', 'Holiday', 'Rainy day'])
    // the other heading is not touched: only the moved one is written
    expect(names(await shown(store, 'investment-accounts'))).toEqual(['Fund'])
    expect((await loadTables(store)).accounts.find((x) => x.id === fund.id)!.updatedAt).toBe(fund.updatedAt)

    const before = JSON.stringify((await loadTables(store)).accounts)
    await placeAccount(store, a.id, [a.id, first, c.id, b.id])
    expect(JSON.stringify((await loadTables(store)).accounts)).toBe(before)

    await store.undo()
    expect(names(await shown(store, 'savings-accounts'))).toEqual(['Savings', 'Instant', 'Holiday', 'Rainy day'])
  })

  it('accounts whose places are the same get places of their own, so the move shows', async () => {
    const { store, make } = await fresh()
    const all = [await make('Car loan', 'loan'), await make('Loan from a friend', 'loan'), await make('Study loan', 'loan')]
    for (const x of all) await updateAccount(store, x.id, { order: 'a0' })
    const list = await shown(store, 'debts')
    await placeAccount(store, list[2].id, [list[0].id, list[2].id, list[1].id])
    const after = await shown(store, 'debts')
    expect(names(after)).toEqual([list[0].name, list[2].name, list[1].name])
    const orders = (await loadTables(store)).accounts.filter((x) => after.some((y) => y.id === x.id)).map((x) => x.order)
    expect(new Set(orders).size).toBe(3)
  })

  it('a virtual account moves among those of its savings account', async () => {
    const { store, make } = await fresh()
    const savings = await make('Savings', 'savings')
    const travel = await addPool(store, { name: 'Travel', accountId: savings.id, openingBalance: 0 })
    const clothing = await addPool(store, { name: 'Clothing', accountId: savings.id, openingBalance: 0 })
    const gifts = await addPool(store, { name: 'Gifts', accountId: savings.id, openingBalance: 0 })
    const order = async () => (await loadTables(store)).pools.filter((p) => !p.deletedAt).sort((x, y) => (x.order < y.order ? -1 : 1)).map((p) => p.name)
    expect(await order()).toEqual(['Travel', 'Clothing', 'Gifts'])
    await placePool(store, gifts.id, [travel.id, gifts.id, clothing.id])
    expect(await order()).toEqual(['Travel', 'Gifts', 'Clothing'])
    await store.undo()
    expect(await order()).toEqual(['Travel', 'Clothing', 'Gifts'])
  })
})
