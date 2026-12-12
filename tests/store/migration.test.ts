import { describe, expect, it } from 'vitest'
import { EMPTY_TABLES, SCHEMA_VERSION, methodNote, newId } from '@/model'
import { applyMutations, parseExportFile, planCards, planCertainRows } from '@/store'

const t0 = Date.now()
const household = { id: newId(), createdAt: t0, updatedAt: t0, deletedAt: null, name: 'Old', baseCurrency: 'EUR', locale: 'en-IE', startMonth: '2026-01' }
const row = { id: newId(), createdAt: t0, updatedAt: t0, deletedAt: null, name: 'Rent', section: 'expense' }
const file = (schemaVersion: number, tables: Record<string, unknown>) => ({ format: 'casa-papel', schemaVersion, exportedAt: t0, deviceId: 'dev', tables, events: [] })

describe('export file migration', () => {
  it('a schema-3 file comes up to date with the new fields at their defaults', () => {
    const parsed = parseExportFile(file(3, { ...EMPTY_TABLES, household: [household], rows: [row] }))
    expect(SCHEMA_VERSION).toBe(26)
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.household[0].planUntil).toBeNull()
    expect(parsed.tables.rows[0].followsRowId).toBeNull()
  })
  it('a schema-1 file still migrates all the way (goals added on the way)', () => {
    const { goals: _goals, ...v1 } = EMPTY_TABLES
    const parsed = parseExportFile(file(1, { ...v1, household: [household] }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.goals).toEqual([])
  })
  it('a schema-4 file needs no rewriting; schema 5 only adds the category-estimate row kind', () => {
    const parsed = parseExportFile(file(4, { ...EMPTY_TABLES, household: [household], rows: [row] }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.rows[0].kind).toBe('plain')
    const estimate = { ...row, id: newId(), name: 'Housing – Not broken down yet', kind: 'category-estimate' }
    expect(parseExportFile(file(5, { ...EMPTY_TABLES, household: [household], rows: [row, estimate] })).tables.rows[1].kind).toBe('category-estimate')
  })
  it('a schema-5 file needs no rewriting; schema 6 adds the rule on a row, empty until one is set', () => {
    const parsed = parseExportFile(file(5, { ...EMPTY_TABLES, household: [household], rows: [row] }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.rows[0].rule).toBeNull()
    expect(parsed.tables.rows[0].ruleShare).toBeNull()
    const ruled = { ...row, id: newId(), name: 'To investments', section: 'transfer', kind: 'to-investment', rule: 'share-of-income', ruleShare: 0.1 }
    expect(parseExportFile(file(6, { ...EMPTY_TABLES, household: [household], rows: [row, ruled] })).tables.rows[1].rule).toBe('share-of-income')
  })
  it('a schema-6 file needs no rewriting; schema 7 adds the row kind for money taken out of a savings account', () => {
    expect(parseExportFile(file(6, { ...EMPTY_TABLES, household: [household], rows: [row] })).schemaVersion).toBe(26)
    const taken = { ...row, id: newId(), name: 'From Savings', section: 'transfer', kind: 'from-savings' }
    expect(parseExportFile(file(7, { ...EMPTY_TABLES, household: [household], rows: [row, taken] })).tables.rows[1].kind).toBe('from-savings')
  })
  it('a schema-7 file needs no rewriting; schema 8 adds setting up on the Statement, off for a household made before it', () => {
    const parsed = parseExportFile(file(7, { ...EMPTY_TABLES, household: [household], rows: [row] }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.household[0]).toMatchObject({ setupOpen: false, dismissedSuggestions: [] })
    expect(parsed.tables.rows[0].templateKey).toBeNull()
    const open = { ...household, setupOpen: true, dismissedSuggestions: ['household:h.gym'] }
    const suggested = { ...row, id: newId(), name: 'Groceries', templateKey: 'h.groceries' }
    const kept = parseExportFile(file(8, { ...EMPTY_TABLES, household: [open], rows: [suggested] }))
    expect(kept.tables.household[0]).toMatchObject({ setupOpen: true, dismissedSuggestions: ['household:h.gym'] })
    expect(kept.tables.rows[0].templateKey).toBe('h.groceries')
  })
  it('a schema-8 file needs no rewriting; schema 9 adds rules on pocket money, with a share of the adult\'s own income', () => {
    const pocket = { ...row, id: newId(), name: 'Sam – Pocket', section: 'transfer', kind: 'pocket-money', pocketMode: 'share-of-pocket-total', pocketShare: 0.5 }
    const parsed = parseExportFile(file(8, { ...EMPTY_TABLES, household: [household], rows: [row, pocket] }))
    expect(parsed.schemaVersion).toBe(26)
    // pocket money from before keeps its share of the pocket total until it gets a rule
    expect(parsed.tables.rows[1]).toMatchObject({ pocketMode: 'share-of-pocket-total', pocketShare: 0.5, rule: null })
    const ruled = { ...pocket, id: newId(), pocketMode: 'fixed', pocketShare: null, rule: 'share-of-own-income', ruleShare: 0.1 }
    expect(parseExportFile(file(9, { ...EMPTY_TABLES, household: [household], rows: [ruled] })).tables.rows[0].rule).toBe('share-of-own-income')
  })
  it('a schema-9 file needs no rewriting; schema 10 adds a share of one income line, with the line it is taken of', () => {
    const parsed = parseExportFile(file(9, { ...EMPTY_TABLES, household: [household], rows: [row] }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.rows[0]).toMatchObject({ rule: null, ruleRowId: null })
    const salary = { ...row, id: newId(), name: 'Child benefit', section: 'income' }
    const ruled = { ...row, id: newId(), name: 'To investments', section: 'transfer', kind: 'to-investment', rule: 'share-of-row', ruleShare: 1, ruleRowId: salary.id }
    expect(parseExportFile(file(10, { ...EMPTY_TABLES, household: [household], rows: [salary, ruled] })).tables.rows[1]).toMatchObject({ rule: 'share-of-row', ruleShare: 1, ruleRowId: salary.id })
  })
  it('a schema-10 file needs no rewriting; schema 11 lets an expense come out of a named account', () => {
    const cell = { rowId: row.id, month: '2026-01', updatedAt: t0, mode: 'items', value: null, items: [{ id: newId(), label: 'Boiler', amount: 900_00, fundedBy: 'savings' }] }
    const parsed = parseExportFile(file(10, { ...EMPTY_TABLES, household: [household], rows: [{ ...row, defaultFundedBy: 'savings' }], cells: [cell] }))
    expect(parsed.schemaVersion).toBe(26)
    // what came out of "Savings balance" is left as it is: it keeps meaning the first savings account
    expect(parsed.tables.rows[0].defaultFundedBy).toBe('savings')
    expect(parsed.tables.cells[0].items[0].fundedBy).toBe('savings')
    const accountId = newId()
    const named = { ...cell, items: [{ ...cell.items[0], fundedBy: `account:${accountId}` }] }
    const kept = parseExportFile(file(11, { ...EMPTY_TABLES, household: [household], rows: [{ ...row, defaultFundedBy: `account:${accountId}` }], cells: [named] }))
    expect(kept.tables.rows[0].defaultFundedBy).toBe(`account:${accountId}`)
    expect(kept.tables.cells[0].items[0].fundedBy).toBe(`account:${accountId}`)
  })
  it('a schema-11 file needs no rewriting; schema 12 gives a cash account a balance of its own', () => {
    const t = Date.UTC(2026, 0, 1)
    const cash = { id: newId(), createdAt: t, updatedAt: t, name: 'Wallet', type: 'cash', currency: 'EUR', openingBalance: 300_00, openingMonth: '2026-01', tracked: false }
    const real = { accountId: cash.id, month: '2026-01', actualBalance: 250_00, updatedAt: t }
    const parsed = parseExportFile(file(11, { ...EMPTY_TABLES, household: [household], accounts: [cash], accountMonths: [real] }))
    expect(parsed.schemaVersion).toBe(26)
    // stored as it was: the account keeps its type, its opening amount, its real balance and even its "untracked" flag
    expect(parsed.tables.accounts[0]).toMatchObject({ type: 'cash', openingBalance: 300_00, tracked: false })
    expect(parsed.tables.accountMonths[0]).toMatchObject({ actualBalance: 250_00 })
  })
  it('a schema-12 file needs no rewriting; schema 13 lets an account be left out of net worth, and none is until it is said', () => {
    const t = Date.UTC(2026, 0, 1)
    const savings = { id: newId(), createdAt: t, updatedAt: t, name: 'Savings', type: 'savings', currency: 'EUR', openingBalance: 1000_00, openingMonth: '2026-01', tracked: true }
    const pocket = { id: newId(), createdAt: t, updatedAt: t, name: 'Sam – Pocket', section: 'transfer', kind: 'pocket-money', accountId: savings.id }
    const parsed = parseExportFile(file(12, { ...EMPTY_TABLES, household: [household], accounts: [savings], rows: [pocket] }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.accounts[0]).toMatchObject({ name: 'Savings', outsideNetWorth: false })
    // an account a pocket money row named "for the overview" is still only named: nothing lands in a counted account
    expect(parsed.tables.rows[0]).toMatchObject({ kind: 'pocket-money', accountId: savings.id })
  })
  it('a schema-13 file needs no rewriting; schema 14 keeps what an archive changed, and an older archive has nothing kept', () => {
    const t = Date.UTC(2026, 0, 1)
    const savings = { id: newId(), createdAt: t, updatedAt: t, name: 'Savings', type: 'savings', currency: 'EUR', openingBalance: 1000_00, openingMonth: '2026-01', tracked: true, archivedMonth: '2026-06' }
    const rent = { id: newId(), createdAt: t, updatedAt: t, name: 'Rent', section: 'expense', archivedMonth: '2026-06' }
    const travel = { id: newId(), createdAt: t, updatedAt: t, name: 'Travel', accountId: savings.id, archivedMonth: '2026-06' }
    const parsed = parseExportFile(file(13, { ...EMPTY_TABLES, household: [household], accounts: [savings], rows: [rent], pools: [travel] }))
    expect(parsed.schemaVersion).toBe(26)
    // archived before the app kept track: still archived, and with no memo of what the archive changed
    expect(parsed.tables.accounts[0]).toMatchObject({ archivedMonth: '2026-06', archiveMemo: null })
    expect(parsed.tables.rows[0]).toMatchObject({ archivedMonth: '2026-06', archiveMemo: null })
    expect(parsed.tables.pools[0]).toMatchObject({ archivedMonth: '2026-06', archiveMemo: null })
  })
  it('a schema-14 file needs no rewriting; schema 15 closes no month, and a month that was closed keeps its mark in the file', () => {
    const t = Date.UTC(2026, 0, 1)
    const closed = { month: '2026-01', closed: true, closedAt: t, pocketTotalOverride: 0, cashBufferOverride: 500_00, updatedAt: t }
    const parsed = parseExportFile(file(14, { ...EMPTY_TABLES, household: [household], monthStates: [closed] }))
    expect(parsed.schemaVersion).toBe(26)
    // the file is read as it is: the app turns the month into one with every line ticked when it opens the data (`planHousekeeping`)
    expect(parsed.tables.monthStates[0]).toMatchObject({ month: '2026-01', closed: true, closedAt: t, cashBufferOverride: 500_00 })
  })
  it('a schema-15 file needs no rewriting; schema 16 adds the mark of an amount that is its month\'s alone, and no stored month carries it', () => {
    const t = Date.UTC(2026, 0, 1)
    const rowId = newId()
    const row = { id: rowId, createdAt: t, updatedAt: t, name: 'Rent', section: 'expense', order: 'a0' }
    // an exception of an older version: the amount for March, and the old amount written into April
    const cells = [
      { rowId, month: '2026-01', mode: 'value', value: 1200_00, items: [], updatedAt: t },
      { rowId, month: '2026-03', mode: 'value', value: 1500_00, items: [], updatedAt: t },
      { rowId, month: '2026-04', mode: 'value', value: 1200_00, items: [], updatedAt: t },
    ]
    const parsed = parseExportFile(file(15, { ...EMPTY_TABLES, household: [household], rows: [row], cells }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.cells.map((c) => [c.month, c.value, c.once])).toEqual([['2026-01', 1200_00, false], ['2026-03', 1500_00, false], ['2026-04', 1200_00, false]])
  })
  it('a schema-16 file needs no rewriting; an old change per month for all currencies stays in the file as it was', () => {
    const old = { ...household, fxDriftMode: 'fixed', fxDriftDefault: 0.015, fxPairDrift: { 'EUR/TRY': 0.02 } }
    const parsed = parseExportFile(file(16, { ...EMPTY_TABLES, household: [old] }))
    expect(parsed.schemaVersion).toBe(26)
    // the app copies it to each currency when it opens the data (`planHousekeeping`), where it knows the currencies in use
    expect(parsed.tables.household[0]).toMatchObject({ fxDriftMode: 'fixed', fxDriftDefault: 0.015, fxPairDrift: { 'EUR/TRY': 0.02 } })
  })
  it('a schema-17 file needs no rewriting: no item carries a conversion, and none is made up', () => {
    const t = Date.UTC(2026, 0, 1)
    const rowId = newId()
    const row = { id: rowId, createdAt: t, updatedAt: t, name: 'Salary', section: 'income', currency: 'USD', order: 'a0' }
    const item = { id: newId(), label: '', amount: 3300_00, status: 'done', fundedBy: 'cash' }
    const parsed = parseExportFile(file(17, { ...EMPTY_TABLES, household: [household], rows: [row], cells: [{ rowId, month: '2026-01', mode: 'items', items: [item], updatedAt: t }] }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.cells[0].items[0].conversion).toBeUndefined()
    expect('conversion' in parsed.tables.cells[0].items[0]).toBe(false)
  })
  it('a schema-18 file needs no rewriting: an investment keeps one rate for every month until its growth changes from a month on', () => {
    const t = Date.UTC(2026, 0, 1)
    const fund = { id: newId(), createdAt: t, updatedAt: t, name: 'Index fund', type: 'investment', currency: 'EUR', openingBalance: 10000_00, openingMonth: '2026-01', investment: { annualRate: 0.06 } }
    const parsed = parseExportFile(file(18, { ...EMPTY_TABLES, household: [household], accounts: [fund] }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.accounts[0].investment).toMatchObject({ annualRate: 0.06 })
    expect('rateChanges' in parsed.tables.accounts[0].investment!).toBe(false)
  })
  it('a schema-19 file needs no rewriting: its current accounts keep their types, and the app puts them right when it opens the data', () => {
    const t = Date.UTC(2026, 0, 1)
    const acc = (name: string, type: string) => ({ id: newId(), createdAt: t, updatedAt: t, name, type, currency: 'EUR', openingBalance: 0, openingMonth: '2026-01', tracked: false })
    const parsed = parseExportFile(file(19, { ...EMPTY_TABLES, household: [household], accounts: [acc('Main', 'checking'), acc('Second', 'checking'), acc('Joint', 'joint')] }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.accounts.map((a) => [a.name, a.type, a.updatedAt])).toEqual([['Main', 'checking', t], ['Second', 'checking', t], ['Joint', 'joint', t]])
  })
  it('a schema-20 file needs no rewriting: no payment methods, the switch off, and nothing says a day or a method', () => {
    const { paymentMethods: _methods, ...v20 } = EMPTY_TABLES
    const cell = { rowId: row.id, month: '2026-01', mode: 'items', items: [{ id: newId(), amount: 40_00 }], updatedAt: t0 }
    const parsed = parseExportFile(file(20, { ...v20, household: [household], rows: [row], cells: [cell] }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.paymentMethods).toEqual([])
    expect(parsed.tables.household[0].payments).toBeUndefined()
    expect(parsed.tables.rows[0].payDay ?? null).toBeNull()
    expect(parsed.tables.rows[0].payMethodId ?? null).toBeNull()
    expect(parsed.tables.cells[0].items[0]).toMatchObject({ date: null })
    expect('methodId' in parsed.tables.cells[0].items[0]).toBe(false)
  })
  it('a schema-21 file needs no rewriting: a method keeps the account it was tied to, has no note, and reads as that account\'s name', () => {
    const acc = { id: newId(), createdAt: t0, updatedAt: t0, name: 'Main account', type: 'checking', currency: 'EUR', openingBalance: 0, openingMonth: '2026-01', tracked: false }
    const sepa = { id: newId(), createdAt: t0, updatedAt: t0, name: 'SEPA', kind: 'direct-debit', accountId: acc.id, ownerEntityId: null, archived: false, order: 'a0' }
    const parsed = parseExportFile(file(21, { ...EMPTY_TABLES, household: [household], accounts: [acc], paymentMethods: [sepa] }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.paymentMethods[0]).toMatchObject({ name: 'SEPA', accountId: acc.id, updatedAt: t0 })
    expect('note' in parsed.tables.paymentMethods[0]).toBe(false)
    expect(methodNote(parsed.tables.paymentMethods[0], parsed.tables.accounts)).toBe('Main account')
  })
  it('a schema-22 file needs no rewriting: a card keeps its mode and a row the card it was bought on, and the app puts them right when it opens the data', () => {
    const card = { id: newId(), createdAt: t0, updatedAt: t0, name: 'Visa', type: 'credit-card', currency: 'EUR', openingBalance: 0, openingMonth: '2026-01', tracked: true, card: { cardMode: 'itemized' } }
    const groceries = { id: newId(), createdAt: t0, updatedAt: t0, name: 'Groceries', section: 'expense', accountId: card.id, order: 'a0' }
    const pay = { id: newId(), createdAt: t0, updatedAt: t0, name: 'Visa – Payment', section: 'transfer', kind: 'card-payment', accountId: card.id, order: 'a1' }
    const parsed = parseExportFile(file(22, { ...EMPTY_TABLES, household: [household], accounts: [card], rows: [groceries, pay] }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.accounts[0]).toMatchObject({ card: { cardMode: 'itemized' }, updatedAt: t0 })
    expect(parsed.tables.rows.map((r) => [r.name, r.section, r.accountId])).toEqual([['Groceries', 'expense', card.id], ['Visa – Payment', 'transfer', card.id]])
    // what the app does with it: the payment stands with the expenses, the purchase names no card, the card has no mode
    const after = applyMutations(parsed.tables, planCards(parsed.tables))
    expect(after.rows.map((r) => [r.name, r.section, r.accountId])).toEqual([['Groceries', 'expense', null], ['Visa – Payment', 'expense', card.id]])
    expect(after.accounts[0].card).toBeUndefined()
  })
  it('a schema-23 file needs no rewriting: its estimates stay estimates in the file, and the app makes them certain from the current month on, once', () => {
    const groceries = { id: newId(), createdAt: t0, updatedAt: t0, name: 'Groceries', section: 'expense', defaultStatus: 'projected', order: 'a0' }
    const tagged = { id: newId(), createdAt: t0, updatedAt: t0, name: 'Rent', section: 'expense', defaultStatus: 'committed', order: 'a1' }
    const estimate = { id: newId(), createdAt: t0, updatedAt: t0, name: 'Living – estimate', section: 'expense', kind: 'category-estimate', defaultStatus: 'projected', order: 'a2' }
    const item = (amount: number, status: string) => ({ id: newId(), label: '', amount, status, fundedBy: 'cash' })
    const cells = [
      { rowId: groceries.id, month: '2026-09', mode: 'items', items: [item(70000, 'projected')], updatedAt: t0 },
      { rowId: groceries.id, month: '2026-12', mode: 'items', items: [item(72000, 'projected'), item(1000, 'done')], updatedAt: t0 },
      { rowId: tagged.id, month: '2026-11', mode: 'items', items: [item(165000, 'projected')], updatedAt: t0 },
    ]
    const parsed = parseExportFile(file(23, { ...EMPTY_TABLES, household: [household], rows: [groceries, tagged, estimate], cells }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.rows.map((r) => r.defaultStatus)).toEqual(['projected', 'committed', 'projected'])
    expect(parsed.tables.household[0].certainByDefault).toBeUndefined()
    // what the app does with it in November 2026
    const after = applyMutations(parsed.tables, planCertainRows(parsed.tables, '2026-11'))
    expect(after.rows.map((r) => r.defaultStatus)).toEqual(['committed', 'committed', 'projected'])
    const statuses = (rowId: string, month: string) => after.cells.find((c) => c.rowId === rowId && c.month === month)?.items.map((i) => i.status)
    // a month that is over keeps what it stored; from the current month on an estimate becomes certain, a tick stays
    expect(statuses(groceries.id, '2026-09')).toEqual(['projected'])
    expect(statuses(groceries.id, '2026-12')).toEqual(['committed', 'done'])
    // a row that was certain already was tagged: its estimate stays one
    expect(statuses(tagged.id, '2026-11')).toEqual(['projected'])
    // November carried September's estimate on: it gets the amount as its own, and reads certain
    expect(after.cells.find((c) => c.rowId === groceries.id && c.month === '2026-11')).toMatchObject({ mode: 'value', value: 70000 })
    expect(after.household[0].certainByDefault).toBe(true)
    // once: a row tagged as an estimate afterwards stays one
    const tagAgain = { ...after, rows: after.rows.map((r) => (r.id === groceries.id ? { ...r, defaultStatus: 'projected' as const } : r)) }
    expect(planCertainRows(tagAgain, '2026-11')).toEqual([])
  })
  it('a schema-24 file needs no rewriting: a loan has no plan and no answer, and reads as a loan', () => {
    const loan = { id: newId(), createdAt: t0, updatedAt: t0, name: 'Car loan', type: 'loan', currency: 'EUR', openingBalance: 500000, openingMonth: '2026-01', tracked: true }
    const parsed = parseExportFile(file(24, { ...EMPTY_TABLES, household: [household], accounts: [loan] }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.accounts[0].plan).toBeUndefined()
    expect(parsed.tables.accounts[0].keepPaidOff).toBeUndefined()
  })
  it('a schema-25 file needs no rewriting: no row and no item says who pays', () => {
    const rent = { id: newId(), createdAt: t0, updatedAt: t0, name: 'Rent', section: 'expense', order: 'a0' }
    const cells = [{ rowId: rent.id, month: '2026-11', mode: 'items', items: [{ id: newId(), label: '', amount: 165000, status: 'committed', fundedBy: 'cash' }], updatedAt: t0 }]
    const parsed = parseExportFile(file(25, { ...EMPTY_TABLES, household: [household], rows: [rent], cells }))
    expect(parsed.schemaVersion).toBe(26)
    expect(parsed.tables.rows[0].paidBy).toBeUndefined()
    expect(parsed.tables.cells[0].items[0].paidBy).toBeUndefined()
  })
  it('a file from a newer app is refused', () => {
    expect(() => parseExportFile(file(27, { ...EMPTY_TABLES, household: [household] }))).toThrow(/newer Casa Papel/)
  })
})
