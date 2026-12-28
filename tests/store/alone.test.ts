import { describe, expect, it } from 'vitest'
import { buildStatement, cellKey, computeEngine, type StatementLine } from '@/engine'
import { monthRange, newId, type CellItem, type MonthKey, type Row } from '@/model'
import {
  CasaDb, Store, addRecurringItem, addRow, archiveRow, canStandAlone, clearCell, loadTables, quickCreateHousehold, restoreRow, saveRowMonth, setCellItems, setCellDone, setCellValue, updateRow,
} from '@/store'

/**
 * "Show this row in the other months too", unticked: a one-time amount whose row stands in its month alone. It is
 * archived from the month after, and an archived row has no line in the months before its first amount.
 */
const months = monthRange('2026-01', '2026-06')
const item = (amount: number, over: Partial<CellItem> = {}): CellItem =>
  ({ id: newId(), label: '', amount, status: 'committed', fundedBy: 'cash', date: null, note: null, recurringItemId: null, kind: 'normal', skipped: false, ...over })

async function fresh() {
  const store = new Store(new CasaDb(`test-${newId()}`))
  await quickCreateHousehold(store, { name: 'Test', baseCurrency: 'EUR', locale: 'en-IE', startMonth: '2026-01' })
  const fee = await addRow(store, { name: 'Broker fee', section: 'expense', categoryId: null })
  return { store, fee }
}
const lines = (list: StatementLine[]): StatementLine[] => list.flatMap((l) => [l, ...lines(l.children)])
/** The months whose Statement has a line for the row. */
async function shownIn(store: Store, rowId: string, months = monthRange('2026-01', '2026-06')): Promise<MonthKey[]> {
  const tables = await loadTables(store)
  const engine = computeEngine({ tables, months })
  return months.filter((m) => lines(buildStatement(tables, engine, m)!.flow.right.lines).some((l) => l.rowId === rowId))
}
const stored = async (store: Store, id: string): Promise<Row> => (await loadTables(store)).rows.find((r) => r.id === id)!
const figures = async (store: Store) => {
  const out = computeEngine({ tables: await loadTables(store), months })
  return { totals: out.totals, netWorth: out.netWorth }
}
const can = async (store: Store, rowId: string, month: MonthKey) => canStandAlone(await loadTables(store), rowId, month)

describe('a row that stands in one month alone', () => {
  it('has a line in that month only, and moves no figure', async () => {
    const { store, fee } = await fresh()
    await setCellValue(store, fee.id, '2026-03', 450_00, 'this-month')
    expect(await shownIn(store, fee.id)).toEqual(months)
    const before = await figures(store)
    await setCellValue(store, fee.id, '2026-03', 450_00, 'this-month', { onlyIn: '2026-03' })
    expect(await shownIn(store, fee.id)).toEqual(['2026-03'])
    expect(await figures(store)).toEqual(before)
    expect((await stored(store, fee.id)).archivedMonth).toBe('2026-04')
  })

  it('is one step with its amount, and one Undo takes both back', async () => {
    const { store, fee } = await fresh()
    await setCellValue(store, fee.id, '2026-03', 450_00, 'this-month', { onlyIn: '2026-03' })
    await store.undo()
    expect((await stored(store, fee.id)).archivedMonth).toBeNull()
    expect((await loadTables(store)).cells.filter((c) => c.rowId === fee.id)).toEqual([])
    expect(await shownIn(store, fee.id)).toEqual(months)
  })

  it('works for a list of items, and for the last month of the plan', async () => {
    const { store, fee } = await fresh()
    await saveRowMonth(store, fee.id, '2026-12', { items: [item(300_00, { label: 'Broker' }), item(50_00, { label: 'Notary' })], scope: 'this-month', row: { onlyIn: '2026-12' } })
    expect((await stored(store, fee.id)).archivedMonth).toBe('2027-01')
    expect(await shownIn(store, fee.id, monthRange('2026-01', '2027-02'))).toEqual(['2026-12'])
    const single = await addRow(store, { name: 'Deposit', section: 'expense', categoryId: null })
    await setCellItems(store, single.id, '2026-02', [item(90_00, { status: 'done' })], 'this-month', { onlyIn: '2026-02' })
    expect(await shownIn(store, single.id)).toEqual(['2026-02'])
  })

  it('comes back when the box is ticked again, when the amount runs on, when it goes on a schedule, and with Restore', async () => {
    const { store, fee } = await fresh()
    const away = () => setCellValue(store, fee.id, '2026-03', 450_00, 'this-month', { onlyIn: '2026-03' })
    await away()
    // ticked as done it is still a row for its month alone
    await setCellDone(store, fee.id, '2026-03', true)
    expect(await can(store, fee.id, '2026-03')).toBe(true)
    expect(await shownIn(store, fee.id)).toEqual(['2026-03'])
    await setCellValue(store, fee.id, '2026-03', 450_00, 'this-month', { onlyIn: null })
    expect(await stored(store, fee.id)).toMatchObject({ archivedMonth: null, archiveMemo: null })
    expect(await shownIn(store, fee.id)).toEqual(months)

    await away()
    await setCellValue(store, fee.id, '2026-03', 450_00, 'from-now-on', { onlyIn: null })
    const out = computeEngine({ tables: await loadTables(store), months })
    expect(months.map((m) => out.cells[cellKey(fee.id, m)].value / 100)).toEqual([0, 0, 450, 450, 450, 450])

    await store.undo()
    const it1 = item(450_00)
    await saveRowMonth(store, fee.id, '2026-03', { items: [it1], repeats: { [it1.id]: { kind: 'every', interval: 1, anchor: 3 } }, scope: 'from-now-on', row: { onlyIn: null } })
    const posted = computeEngine({ tables: await loadTables(store), months })
    expect(months.map((m) => posted.cells[cellKey(fee.id, m)].value / 100)).toEqual([0, 0, 450, 450, 450, 450])

    await store.undo()
    expect((await stored(store, fee.id)).archivedMonth).toBe('2026-04')
    await restoreRow(store, fee.id)
    expect(await shownIn(store, fee.id)).toEqual(months)
  })

  it('a zero typed before the amount keeps no line open', async () => {
    const { store, fee } = await fresh()
    await setCellValue(store, fee.id, '2026-02', 0, 'from-now-on')
    await setCellValue(store, fee.id, '2026-03', 450_00, 'this-month', { onlyIn: '2026-03' })
    expect(await shownIn(store, fee.id)).toEqual(['2026-03'])
  })

  it('with its amount cleared it has a line again, so that it can be found', async () => {
    const { store, fee } = await fresh()
    await setCellValue(store, fee.id, '2026-03', 450_00, 'this-month', { onlyIn: '2026-03' })
    await clearCell(store, fee.id, '2026-03')
    expect(await shownIn(store, fee.id)).toEqual(['2026-01', '2026-02', '2026-03'])
  })
})

describe('when a row can stand alone', () => {
  it('not with an amount in another month, nor with one that runs on', async () => {
    const { store, fee } = await fresh()
    expect(await can(store, fee.id, '2026-03')).toBe(true)
    await setCellValue(store, fee.id, '2026-03', 450_00, 'this-month')
    expect(await can(store, fee.id, '2026-03')).toBe(true)
    expect(await can(store, fee.id, '2026-02')).toBe(false)
    await setCellValue(store, fee.id, '2026-05', 20_00, 'this-month')
    expect(await can(store, fee.id, '2026-03')).toBe(false)
    await expect(setCellValue(store, fee.id, '2026-03', 450_00, 'this-month', { onlyIn: '2026-03' })).rejects.toThrow('"Broker fee" cannot stand in one month alone')
    expect((await stored(store, fee.id)).archivedMonth).toBeNull()

    const gym = await addRow(store, { name: 'Gym', section: 'expense', categoryId: null })
    await setCellValue(store, gym.id, '2026-03', 30_00, 'from-now-on')
    expect(await can(store, gym.id, '2026-03')).toBe(false)
  })

  it('not on a schedule, following a row, or while another row needs it', async () => {
    const { store, fee } = await fresh()
    const other = await addRow(store, { name: 'Service', section: 'expense', categoryId: null })
    await updateRow(store, other.id, { followsRowId: fee.id })
    expect(await can(store, fee.id, '2026-03')).toBe(false)
    expect(await can(store, other.id, '2026-03')).toBe(false)
    await updateRow(store, other.id, { followsRowId: null })
    expect(await can(store, fee.id, '2026-03')).toBe(true)

    const bonus = await addRow(store, { name: 'Bonus', section: 'income', categoryId: null })
    await updateRow(store, fee.id, { deductedFromRowId: bonus.id })
    expect(await can(store, bonus.id, '2026-03')).toBe(false)
    // the row that is taken off the income can: the income loses nothing by it
    expect(await can(store, fee.id, '2026-03')).toBe(true)

    await addRecurringItem(store, { name: 'Fee', rowId: fee.id, amount: 10_00, startMonth: '2026-05' })
    expect(await can(store, fee.id, '2026-03')).toBe(false)
  })

  it('of a row archived by hand only where that changed nothing else, from the month after', async () => {
    const { store, fee } = await fresh()
    await setCellValue(store, fee.id, '2026-03', 450_00, 'this-month')
    await archiveRow(store, fee.id, '2026-04')
    // what archiving by hand leaves is what the box leaves
    expect(await shownIn(store, fee.id)).toEqual(['2026-03'])
    expect(await can(store, fee.id, '2026-03')).toBe(true)
    await archiveRow(store, fee.id, '2026-06')
    expect(await can(store, fee.id, '2026-03')).toBe(false)

    const rent = await addRow(store, { name: 'Flat', section: 'expense', categoryId: null })
    const follows = await addRow(store, { name: 'Heating', section: 'expense', categoryId: null })
    await updateRow(store, follows.id, { followsRowId: rent.id })
    await setCellValue(store, rent.id, '2026-03', 100_00, 'this-month')
    await archiveRow(store, rent.id, '2026-04')
    // its archive set a follower free: only "Restore" puts that back
    expect(await can(store, rent.id, '2026-03')).toBe(false)
  })
})
