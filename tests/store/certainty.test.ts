import { afterEach, describe, expect, it } from 'vitest'
import { cellKey, computeEngine } from '@/engine'
import { monthRange, newId } from '@/model'
import {
  CasaDb, Store, addCategory, addRecurringItem, addRow, loadTables, postRecurring, quickCreateHousehold, saveRowMonth, setCategoryEstimate, setCellDone, setCellItems, setItemStatus,
} from '@/store'
import { restoreToday, setToday } from '../today'

const months = monthRange('2026-01', '2026-06')

async function fresh() {
  const store = new Store(new CasaDb(`test-${newId()}`))
  await quickCreateHousehold(store, { name: 'T', baseCurrency: 'EUR', locale: 'en-IE', startMonth: '2026-01' })
  return store
}

const itemsOf = async (store: Store, rowId: string, month: string) => (await loadTables(store)).cells.find((c) => c.rowId === rowId && c.month === month)?.items ?? []
const statusesOf = async (store: Store, rowId: string) => {
  const out = computeEngine({ tables: await loadTables(store), months })
  return months.map((m) => out.cells[cellKey(rowId, m)].status)
}

/** A row with one schedule every month from January, landed in every month of the half year. */
async function scheduled(store: Store) {
  const row = await addRow(store, { name: 'Public transport', section: 'expense' })
  const schedule = await addRecurringItem(store, { name: 'Erkin', rowId: row.id, amount: 6300, startMonth: '2026-01', cadence: { intervalMonths: 1, anchorMonth: 1 } })
  await postRecurring(store, months)
  return { row, schedule }
}

describe('every row is certain unless it is tagged as an estimate', () => {
  afterEach(restoreToday)

  it('a new row is certain, and so is what its schedule lands; an expense category\'s estimate stays an estimate', async () => {
    const store = await fresh()
    const { row } = await scheduled(store)
    expect(row.defaultStatus).toBe('committed')
    expect(await statusesOf(store, row.id)).toEqual(months.map(() => 'committed'))
    const living = await addCategory(store, { name: 'Living', section: 'expense' })
    const estimate = await setCategoryEstimate(store, living.id, '2026-01', 50000)
    expect(estimate.defaultStatus).toBe('projected')
    expect((await loadTables(store)).household[0].certainByDefault).toBe(true)
  })

  it('a scheduled item set to an estimate "this and following months" stays one in the months after, and back to certain the same way', async () => {
    setToday('2026-01-15')
    const store = await fresh()
    const { row } = await scheduled(store)
    const [march] = await itemsOf(store, row.id, '2026-03')
    await saveRowMonth(store, row.id, '2026-03', { items: [{ ...march, status: 'projected' }], applyTo: { [march.id]: 'from-now-on' }, scope: 'this-month' })
    expect(await statusesOf(store, row.id)).toEqual(['committed', 'committed', 'projected', 'projected', 'projected', 'projected'])
    // the schedule says so itself: a month landed again keeps it
    await postRecurring(store, months)
    expect(await statusesOf(store, row.id)).toEqual(['committed', 'committed', 'projected', 'projected', 'projected', 'projected'])
    expect((await loadTables(store)).recurringItems.filter((r) => !r.deletedAt && r.rowId === row.id).map((r) => [r.startMonth, r.status ?? null])).toEqual([['2026-01', null], ['2026-03', 'projected']])

    const [may] = await itemsOf(store, row.id, '2026-05')
    await saveRowMonth(store, row.id, '2026-05', { items: [{ ...may, status: 'committed' }], applyTo: { [may.id]: 'from-now-on' }, scope: 'this-month' })
    expect(await statusesOf(store, row.id)).toEqual(['committed', 'committed', 'projected', 'projected', 'committed', 'committed'])
  })

  it('"Only this month" keeps the estimate in its month alone, and landing the months again leaves it', async () => {
    setToday('2026-01-15')
    const store = await fresh()
    const { row } = await scheduled(store)
    const [march] = await itemsOf(store, row.id, '2026-03')
    await saveRowMonth(store, row.id, '2026-03', { items: [{ ...march, status: 'projected' }], scope: 'this-month' })
    await postRecurring(store, months)
    expect(await statusesOf(store, row.id)).toEqual(['committed', 'committed', 'projected', 'committed', 'committed', 'committed'])
  })

  it('a tick keeps how sure the item was: taken off, it is an estimate again', async () => {
    const store = await fresh()
    const { row } = await scheduled(store)
    const [march] = await itemsOf(store, row.id, '2026-03')
    await setItemStatus(store, row.id, '2026-03', march.id, 'projected')
    await setItemStatus(store, row.id, '2026-03', march.id, 'done')
    expect((await itemsOf(store, row.id, '2026-03'))[0]).toMatchObject({ status: 'done', was: 'projected' })
    await setItemStatus(store, row.id, '2026-03', march.id, 'undone')
    const [back] = await itemsOf(store, row.id, '2026-03')
    expect(back.status).toBe('projected')
    expect(back.was).toBeUndefined()
  })

  it('an amount set to an estimate from a month on stays one in the months it carries into, also once its month is ticked', async () => {
    const store = await fresh()
    const row = await addRow(store, { name: 'Groceries', section: 'expense' })
    await setCellItems(store, row.id, '2026-02', [{ id: newId(), label: '', amount: 70000, status: 'projected', fundedBy: 'cash', date: null, note: null, recurringItemId: null, kind: 'normal', skipped: false }], 'from-now-on')
    expect((await statusesOf(store, row.id)).slice(1)).toEqual(['projected', 'projected', 'projected', 'projected', 'projected'])
    await setCellDone(store, row.id, '2026-02', true)
    expect((await statusesOf(store, row.id)).slice(1)).toEqual(['done', 'projected', 'projected', 'projected', 'projected'])
    await setCellDone(store, row.id, '2026-02', false)
    expect((await statusesOf(store, row.id)).slice(1)).toEqual(['projected', 'projected', 'projected', 'projected', 'projected'])
  })
})
