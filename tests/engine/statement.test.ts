import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { buildStatement, computeEngine, type EngineOutput, type Statement } from '@/engine'
import { CategorySchema, FxRateSchema, GoalSchema, RecurringItemSchema, accountRef, monthRange, newId, poolRef, type Goal, type MonthKey, type Tables } from '@/model'
import { applyMutations, planRecurringPosts, ruleMutations, type RuleChoice, type RuleTarget } from '@/store'
import { buildDemoTables } from '@/demo/demoHousehold'
import type { RawFixture } from './fixtures/rawFixture'
import { v2ToTables } from './fixtures/v2Adapter'
import { T0, account, actual, cellItems, cellValue, household, pool, row, tables } from './helpers'
import { all, calculatedOf, coveringOf, expectSound, find, topLine } from './sound'
import { restoreToday, setToday } from '../today'

const months = monthRange('2026-01', '2026-03')
const fixture = JSON.parse(readFileSync(new URL('./golden/v2-raw.json', import.meta.url), 'utf8')) as RawFixture
const fx = (pair: string, month: string, rate: number) => FxRateSchema.parse({ pair, month, rate, source: 'manual', updatedAt: T0 })
const goal = (over: Partial<Goal> & { name: string; kind: Goal['kind'] }): Goal => GoalSchema.parse({ id: newId(), createdAt: T0, updatedAt: T0, order: 'a0', startMonth: '2026-01', ...over })

function statementFor(t: Tables, m: MonthKey, range: MonthKey[] = months): { s: Statement; out: EngineOutput } {
  const out = computeEngine({ tables: t, months: range })
  return { s: buildStatement(t, out, m)!, out }
}

describe('the Statement balances', () => {
  const demo = buildDemoTables()
  const demoMonths = monthRange('2026-09', '2027-12')
  const posted = applyMutations(demo, planRecurringPosts(demo, demoMonths))
  const v2 = v2ToTables(fixture)
  const withRule = (t: Tables, closingRule: 'savings-plug' | 'leftover-plug'): Tables => ({ ...t, household: t.household.map((h) => ({ ...h, closingRule })) })

  it.each(['savings-plug', 'leftover-plug'] as const)('for every month of the demo household (%s)', (rule) => {
    expectSound(withRule(demo, rule), demoMonths)
    expectSound(withRule(posted, rule), demoMonths)
  })

  it.each(['savings-plug', 'leftover-plug'] as const)('for every month of the public fixture (%s)', (rule) => {
    expectSound(withRule(v2.tables, rule), v2.months)
  })

  it.each(['savings-plug', 'leftover-plug'] as const)('with a rule on every account from a month on, and the months before it as they were (%s)', (rule) => {
    const rainy = account({ name: 'Rainy day', type: 'savings', openingMonth: '2026-09', order: 'zz' })
    const start: Tables = { ...withRule(posted, rule), accounts: [...posted.accounts, rainy] }
    const from: MonthKey = '2027-01'
    const named = (name: string) => start.rows.find((r) => r.name === name)!
    let t = start
    const set = (target: RuleTarget, choice: RuleChoice) => { t = applyMutations(t, ruleMutations(t, target, choice, from).mutations) }
    set({ rowId: named('To investments').id }, { kind: 'share-of-income', share: 0.1 })
    set({ rowId: named('To Travel').id }, { kind: 'share-of-rest', share: 0.25 })
    set({ rowId: named('To Clothing').id }, { kind: 'fixed', amount: 9000 })
    // the rest moves to a second savings account (or is taken for the first time), and the first one gets half of what is left
    set({ accountId: rainy.id }, { kind: 'rest' })
    set({ rowId: named('To savings').id }, { kind: 'share-of-rest', share: 0.5 })
    expect(t.household[0].closingRule).toBe('savings-plug')
    expectSound(t, demoMonths)
    const was = computeEngine({ tables: start, months: demoMonths })
    const now = computeEngine({ tables: t, months: demoMonths })
    expect(now.totals['2027-02'].rest).not.toBeNull()
    for (const m of demoMonths.filter((x) => x < from)) {
      expect(now.netWorth[m], m).toBe(was.netWorth[m])
      expect({ ...now.totals[m], rest: null, leftForShares: 0 }, m).toEqual({ ...was.totals[m], rest: null, leftForShares: 0 })
    }
  })

  it.each(['savings-plug', 'leftover-plug'] as const)('and the change in net worth is the month: income minus spending plus what investments earned (%s)', (rule) => {
    const t = withRule(posted, rule)
    const out = computeEngine({ tables: t, months: demoMonths })
    for (const m of demoMonths) {
      const s = buildStatement(t, out, m)!
      const tot = out.totals[m]
      const growth = t.accounts.filter((a) => a.type === 'investment').reduce((g, a) => {
        const line = find(s, `acc:${a.id}`)!
        const r = out.accounts[a.id].months[m]
        return g + line.change! - r.inflow + r.outflow
      }, 0)
      // what a statement says is owed beyond what the plan worked out (the demo's card, in October) is a debt the month did not plan
      const unplanned = t.accounts.filter((a) => a.type === 'credit-card' || a.type === 'loan').reduce((d, a) => d + (out.accounts[a.id]?.months[m]?.adjustment ?? 0), 0)
      // money taken out of your own accounts comes in without being earned
      // a payment brings a debt down, so it costs the month and leaves net worth as it was; pocket money and money moved elsewhere are gone
      expect(topLine(s, 'claims', 'net-worth')!.change, m).toBe(tot.income - tot.fromAccounts - (tot.expensesTotal - tot.debt + tot.pocket + tot.moved) + growth - unplanned)
    }
  })
})

describe('the Statement, the month', () => {
  it('sorts the demo\'s September into its two sides', () => {
    const t = buildDemoTables()
    const { s } = statementFor(t, '2026-09', monthRange('2026-09', '2026-12'))
    expect(s.flow.left.lines.map((l) => l.label)).toEqual(['Income', 'From accounts'])
    // the section for money from the household's accounts is always there, empty until something comes out of one
    expect(topLine(s, 'in', 'from-accounts')).toMatchObject({ amount: 0, empty: true, children: [] })
    expect(s.flow.left.total).toBe(725500)
    // first what the month costs, then what happens with what is left
    expect(s.flow.right.lines.map((l) => l.label)).toEqual(['Expenses', 'From what is left'])
    const expenses = topLine(s, 'out', 'expenses')!
    expect(expenses.children.map((c) => c.label)).toEqual(['Housing', 'Living', 'Transport', 'Family & pets', 'Fun', 'Personal'])
    expect(expenses.children.find((c) => c.label === 'Housing')).toMatchObject({ kind: 'category', amount: 186000 })
    // an itemized row opens to its items
    expect(find(s, expenses.children.find((c) => c.label === 'Personal')!.children[0].id)!.children.map((c) => [c.label, c.amount, c.status])).toEqual([['Concert tickets', 4500, 'done'], ['Books', 1700, 'done']])
    // pocket money is shared out of what is left, so it leads that block, a line per adult
    const setAside = topLine(s, 'out', 'set-aside')!
    expect(setAside.children.map((c) => [c.label, c.kind])).toEqual([['Sam – Pocket', 'row'], ['Alex – Pocket', 'row'], ['To savings', 'row'], ['To investments', 'row'], ['To Travel', 'row'], ['To Clothing', 'row']])
    expect(setAside.children.slice(0, 2).map((c) => [c.amount, c.automatic])).toEqual([[50000, false], [50000, false]])
    // the rest: income − expenses − pocket money − the three typed transfers
    expect(setAside.children[2]).toMatchObject({ balancing: true, automatic: true, amount: 725500 - 335700 - 100000 - 80000 })
    expect(expenses.amount).toBe(335700)
    expect(find(s, 'pocket')).toBeUndefined()
  })

  it('shows spending from a virtual account on both sides', () => {
    const { s } = statementFor(buildDemoTables(), '2026-10', monthRange('2026-09', '2026-12'))
    // one group on the left for everything from the accounts; what an expense took is a calculated line in it
    expect(s.flow.left.lines.map((l) => l.label)).toEqual(['Income', 'From accounts'])
    expect(topLine(s, 'in', 'from-accounts')).toMatchObject({ label: 'From accounts', amount: 48000 })
    const sources = calculatedOf(s)
    // every line there leads with the account the money came out of and says what kind of account it is
    expect(sources.map((c) => [c.kind, c.label, c.accountKind, c.amount, c.chip, c.calculated])).toEqual([['source', 'From Travel', 'virtual account', 48000, 'calculated', true]])
    expect(sources[0].children.map((c) => [c.kind, c.label])).toEqual([['note', 'Travel']])
    expect(find(s, 'cat:expense:' + sources[0].children[0].rowId)).toBeUndefined()
    expect(all(s).find((l) => l.kind === 'row' && l.label === 'Travel')!.amount).toBe(48000)
  })

  it('marks an estimate on its line and on the category above it', () => {
    const { s } = statementFor(buildDemoTables(), '2026-11', monthRange('2026-09', '2026-12'))
    const coat = all(s).find((l) => l.kind === 'row' && l.label === 'Clothing')!
    expect(coat).toMatchObject({ estimate: true, status: 'projected', amount: 18000 })
    expect(all(s).find((l) => l.kind === 'category' && l.label === 'Fun')!.estimate).toBe(true)
    // an amount carried forward on a row that defaults to an estimate is one too; a certain row is not
    expect(all(s).find((l) => l.kind === 'row' && l.label === 'The flat – Utilities')).toMatchObject({ estimate: true, amount: 21000 })
    expect(all(s).find((l) => l.kind === 'row' && l.label === 'Robin – Childcare')).toMatchObject({ estimate: false, amount: 38000 })
    expect(all(s).find((l) => l.kind === 'category' && l.label === 'Housing')!.estimate).toBe(true)
    expect(all(s).find((l) => l.kind === 'row' && l.label === 'Other income')).toMatchObject({ estimate: true, amount: 15000 })
    expect(all(s).find((l) => l.kind === 'row' && l.label === 'Sam – Salary')!.estimate).toBe(false)
  })

  it('a short month under the savings plug takes from savings on the left', () => {
    const savings = account({ name: 'Savings', type: 'savings', openingBalance: 2000_00 })
    const salary = row({ name: 'Salary', section: 'income' })
    const rent = row({ name: 'Rent', section: 'expense', order: 'b0' })
    const toSavings = row({ name: 'To savings', section: 'transfer', kind: 'to-savings', accountId: savings.id, order: 'c0' })
    const t = tables({ household: [household({ cashBuffer: 50_00 })], accounts: [savings], rows: [salary, rent, toSavings], cells: [cellValue(salary.id, '2026-01', 1000_00), cellValue(rent.id, '2026-01', 1500_00)] })
    const { s } = statementFor(t, '2026-01')
    expect(coveringOf(s).map((c) => [c.label, c.accountKind, c.amount, c.balancing, c.rowId, c.chip])).toEqual([['From Savings', undefined, 550_00, true, toSavings.id, 'to cover the month']])
    expect(s.flow.left.lines.map((l) => l.label)).toEqual(['Income', 'From accounts'])
    expect(topLine(s, 'out', 'set-aside')!.children.map((c) => [c.label, c.amount])).toEqual([['Kept in account', 50_00]])
    expect([s.flow.left.total, s.flow.right.total]).toEqual([1550_00, 1550_00])
    expect(find(s, `acc:${savings.id}`)).toMatchObject({ amount: 1450_00, change: -550_00 })
    expectSound(t, months)
  })

  it('a short month with a typed savings amount takes from the account on the left', () => {
    const main = account({ name: 'Main', type: 'checking', openingBalance: 500_00, tracked: false })
    const salary = row({ name: 'Salary', section: 'income' })
    const rent = row({ name: 'Rent', section: 'expense', order: 'b0' })
    const toSavings = row({ name: 'To savings', section: 'transfer', kind: 'to-savings', order: 'c0' })
    const t = tables({ household: [household({ closingRule: 'leftover-plug' })], accounts: [main], rows: [salary, rent, toSavings], cells: [cellValue(salary.id, '2026-01', 1000_00), cellValue(rent.id, '2026-01', 1200_00), cellValue(toSavings.id, '2026-01', 100_00), cellValue(rent.id, '2026-02', 600_00)] })
    const { s } = statementFor(t, '2026-01')
    expect(coveringOf(s).map((c) => [c.label, c.accountKind, c.amount, c.balancing])).toEqual([['From the account', 'main account', 300_00, true]])
    expect(topLine(s, 'out', 'set-aside')!.children.map((c) => [c.label, c.amount, c.balancing])).toEqual([['To savings', 100_00, undefined]])
    expect(find(s, 'main')).toMatchObject({ label: 'Main', amount: 200_00, change: -300_00, calculated: true })
    // a good month closes on the right with the leftover
    const feb = statementFor(t, '2026-02').s
    expect(coveringOf(feb)).toEqual([])
    expect(topLine(feb, 'out', 'set-aside')!.children.map((c) => [c.label, c.amount, c.balancing])).toEqual([['To savings', 100_00, undefined], ['Leftover', 300_00, true]])
    expectSound(t, months)
  })

  it('keeps the rest in the sum when the plug has no row to land in, and says so', () => {
    const salary = row({ name: 'Salary', section: 'income' })
    const t = tables({ household: [household()], rows: [salary], cells: [cellValue(salary.id, '2026-01', 1000_00)] })
    const { s } = statementFor(t, '2026-01')
    expect(topLine(s, 'out', 'set-aside')!.children.map((c) => [c.label, c.amount, c.balancing])).toEqual([['To savings', 1000_00, true]])
    expect(s.warnings).toEqual(['The rest of the month has no "To savings" row to go to.'])
    expectSound(t, months)
  })

  it('carries a foreign amount in the household currency and remembers the original', () => {
    const savings = account({ name: 'Savings', type: 'savings', openingBalance: 1000_00 })
    const salary = row({ name: 'Salary', section: 'income', currency: 'USD' })
    const hotel = row({ name: 'Hotel', section: 'expense', currency: 'USD', order: 'b0' })
    const lost = row({ name: 'Fees', section: 'expense', currency: 'GBP', order: 'b1' })
    const toSavings = row({ name: 'To savings', section: 'transfer', kind: 'to-savings', accountId: savings.id, order: 'c0' })
    const t = tables({
      household: [household()], accounts: [savings], rows: [salary, hotel, lost, toSavings], fxRates: [fx('USD/EUR', '2026-01', 0.9137)],
      // three parts that each round on their own: cash, savings, and no rounding luck
      cells: [cellValue(salary.id, '2026-01', 3000_00), cellItems(hotel.id, '2026-01', [{ label: 'Night one', amount: 33_33 }, { label: 'Night two', amount: 33_33, fundedBy: 'savings' }, { label: 'Tax', amount: 1_11 }]), cellValue(lost.id, '2026-01', 10_00)],
    })
    const { s, out } = statementFor(t, '2026-01')
    expect(all(s).find((l) => l.label === 'Salary')).toMatchObject({ amount: 2741_10, native: { amount: 3000_00, currency: 'USD' } })
    const hotelLine = all(s).find((l) => l.kind === 'row' && l.label === 'Hotel')!
    const f = out.cells[`${hotel.id}|2026-01`].funding
    expect(hotelLine.amount).toBe(f.cash + f.savings)
    // the items stay in the row's own currency
    expect(hotelLine.children.map((c) => [c.label, c.amount, c.currency])).toEqual([['Night one', 33_33, 'USD'], ['Night two', 33_33, 'USD'], ['Tax', 1_11, 'USD']])
    expect(all(s).find((l) => l.label === 'Fees')).toMatchObject({ missingRate: true, amount: 10_00, native: { amount: 10_00, currency: 'GBP' } })
    // spending "from savings" names the savings account it comes out of, and the name is all it says
    expect(calculatedOf(s).map((c) => [c.label, c.accountKind, c.amount])).toEqual([['From Savings', undefined, f.savings]])
    expectSound(t, months)
  })

  it('counts a card\'s payment with the expenses, as a loan\'s, and links it to the card it brings down', () => {
    const visa = account({ name: 'Visa', type: 'credit-card', openingBalance: 200_00 })
    const amex = account({ name: 'Amex', type: 'credit-card', openingBalance: 500_00, order: 'a1' })
    const salary = row({ name: 'Salary', section: 'income' })
    const shopping = row({ name: 'Shopping', section: 'expense', order: 'b0' })
    const payVisa = row({ name: 'Pay Visa', section: 'expense', kind: 'card-payment', accountId: visa.id, order: 'c0' })
    const payAmex = row({ name: 'Pay Amex', section: 'expense', kind: 'card-payment', accountId: amex.id, order: 'c1' })
    const t = tables({ household: [household()], accounts: [visa, amex], rows: [salary, shopping, payVisa, payAmex], cells: [cellValue(salary.id, '2026-01', 2000_00), cellValue(shopping.id, '2026-01', 150_00), cellValue(payVisa.id, '2026-01', 200_00), cellValue(payAmex.id, '2026-01', 300_00)] })
    const { s } = statementFor(t, '2026-01')
    expect(topLine(s, 'out', 'expenses')!.children.map((c) => [c.label, c.amount, !!c.memo])).toEqual([['Shopping', 150_00, false], ['Pay Visa', 200_00, false], ['Pay Amex', 300_00, false]])
    expect(topLine(s, 'out', 'expenses')!.amount).toBe(650_00)
    // no payment only "moves money" any more: nothing stands under "Moved elsewhere"
    expect(topLine(s, 'out', 'moved')).toBeUndefined()
    expect(topLine(s, 'out', 'set-aside')!.children.map((c) => [c.label, c.amount])).toEqual([['To savings', 1350_00]])
    expect(all(s).find((l) => l.label === 'Pay Amex')!.link).toMatchObject({ text: 'Pays off Amex' })
    expect(all(s).find((l) => l.label === 'Pay Visa')!.link).toMatchObject({ text: 'Pays off Visa' })
    expect(topLine(s, 'claims', 'debts')!.children.map((c) => [c.label, c.amount, c.change, c.link?.text, c.note])).toEqual([
      ['Visa', 0, -200_00, 'Paid off by Pay Visa', undefined], ['Amex', 200_00, -300_00, 'Paid off by Pay Amex', undefined],
    ])
    // the main account holds nothing back for a card
    expect(find(s, 'main')).toMatchObject({ label: 'Main account', amount: 0, change: 0 })
    expect(find(s, 'main')!.children.map((c) => [c.label, c.amount])).toEqual([['At the start of the month', 0]])
    expectSound(t, months)
  })

  it('puts a loan\'s payment with the expenses, in its row\'s category, and pocket money with what is left', () => {
    const transport = CategorySchema.parse({ id: newId(), createdAt: T0, updatedAt: T0, name: 'Transport', section: 'expense', order: 'a0' })
    const carLoan = account({ name: 'Car loan', type: 'loan', openingBalance: 9000_00 })
    const student = account({ name: 'Student loan', type: 'loan', openingBalance: 4000_00, order: 'a1' })
    const savings = account({ name: 'Savings', type: 'savings', openingBalance: 1000_00, order: 'a2' })
    const salary = row({ name: 'Salary', section: 'income' })
    const fuel = row({ name: 'The car – Fuel', section: 'expense', categoryId: transport.id, order: 'b0' })
    const payCar = row({ name: 'Car loan – Payment', section: 'expense', kind: 'debt-payment', categoryId: transport.id, accountId: carLoan.id, order: 'b1' })
    const payStudent = row({ name: 'Student loan – Payment', section: 'expense', kind: 'debt-payment', accountId: student.id, order: 'b2' })
    const pocketRow = row({ name: 'Sam – Pocket', section: 'transfer', kind: 'pocket-money', order: 'c0' })
    const toSavings = row({ name: 'To savings', section: 'transfer', kind: 'to-savings', accountId: savings.id, order: 'c1' })
    const t = tables({
      household: [household()], accounts: [carLoan, student, savings], categories: [transport], rows: [salary, fuel, payCar, payStudent, pocketRow, toSavings],
      cells: [cellValue(salary.id, '2026-01', 4000_00), cellValue(fuel.id, '2026-01', 377_00), cellValue(payCar.id, '2026-01', 530_00), cellValue(payStudent.id, '2026-01', 100_00), cellValue(pocketRow.id, '2026-01', 250_00)],
    })
    const { s, out } = statementFor(t, '2026-01')
    expect(s.flow.right.lines.map((l) => [l.label, l.amount])).toEqual([['Expenses', 1007_00], ['From what is left', 2993_00]])
    // what has to be paid: the car's loan beside the car's fuel, a payment without a category under "No category"
    const expenses = topLine(s, 'out', 'expenses')!
    expect(expenses.children.map((c) => [c.label, c.amount, c.children.map((r) => r.label)])).toEqual([
      ['Transport', 907_00, ['The car – Fuel', 'Car loan – Payment']], ['No category', 100_00, ['Student loan – Payment']],
    ])
    // what is shared out of the rest: pocket money first, then the account that takes the rest
    expect(topLine(s, 'out', 'set-aside')!.children.map((c) => [c.label, c.amount, c.balancing])).toEqual([['Sam – Pocket', 250_00, undefined], ['To savings', 2743_00, true]])
    // the payment still brings its loan down, and the two lines point at each other
    const debtLine = find(s, `acc:${carLoan.id}`)!
    expect(debtLine).toMatchObject({ amount: 8470_00, change: -530_00, link: { to: [payCar.id], text: 'Paid off by Car loan – Payment' } })
    expect(find(s, payCar.id)!.link).toEqual({ to: [debtLine.id], text: 'Pays off Car loan' })
    // the Grid's "Expenses total" is the same figure: payments in, pocket money out
    expect(out.totals['2026-01']).toMatchObject({ expensesTotal: 1007_00, debt: 630_00, pocket: 250_00, moved: 0 })
    expectSound(t, months)
  })

  it('gives plain transfers, withdrawals and deductions their own places', () => {
    const invest = account({ name: 'Fund', type: 'investment', openingBalance: 5000_00 })
    const salary = row({ name: 'Salary', section: 'income' })
    const tax = row({ name: 'Tax', section: 'expense', deductedFromRowId: salary.id, followsRowId: salary.id, followShare: 0.25, order: 'b0' })
    const gift = row({ name: 'To grandma', section: 'transfer', order: 'c0' })
    const sell = row({ name: 'Sell fund', section: 'transfer', kind: 'from-investment', accountId: invest.id, order: 'c1' })
    const t = tables({ household: [household()], accounts: [invest], rows: [salary, tax, gift, sell], cells: [cellValue(salary.id, '2026-01', 4000_00), cellValue(gift.id, '2026-01', 100_00), cellValue(sell.id, '2026-01', 500_00)] })
    const { s } = statementFor(t, '2026-01')
    expect(s.flow.left.lines.map((l) => [l.label, l.amount])).toEqual([['Income', 4000_00], ['From accounts', 500_00]])
    // a row that takes money out of an account is shown under that account's name; its own name follows
    expect(topLine(s, 'in', 'from-accounts')!.children.map((c) => [c.kind, c.rowId, c.label, c.accountKind, c.ownName, c.chip])).toEqual([['row', sell.id, 'From Fund', undefined, 'Sell fund', undefined]])
    expect(all(s).find((l) => l.label === 'Salary')!.net).toBe(3000_00)
    expect(all(s).find((l) => l.label === 'Tax')).toMatchObject({ amount: 1000_00, automatic: true })
    expect(s.flow.right.lines.map((l) => [l.label, l.amount])).toEqual([['Expenses', 1000_00], ['Moved elsewhere', 100_00], ['From what is left', 3400_00]])
    expectSound(t, months)
  })

  it('a row that moves money stands with what is set aside when it names an account, and leaves the plan when it names none', () => {
    const main = account({ name: 'Main', type: 'checking', openingBalance: 0, tracked: false })
    const wallet = account({ name: 'Wallet', type: 'cash', openingBalance: 150_00, order: 'a1' })
    const salary = row({ name: 'Salary', section: 'income' })
    const toWallet = row({ name: 'To Wallet', section: 'transfer', accountId: wallet.id, order: 'c0' })
    const gift = row({ name: 'To grandma', section: 'transfer', order: 'c1' })
    // a current account has no balance of its own to go into: such a row names no account that receives the money
    const between = row({ name: 'To the other current account', section: 'transfer', accountId: main.id, order: 'c2' })
    const t = tables({
      household: [household({ closingRule: 'leftover-plug' })], accounts: [main, wallet], rows: [salary, toWallet, gift, between],
      cells: [cellValue(salary.id, '2026-01', 4000_00), cellValue(toWallet.id, '2026-01', 100_00), cellValue(gift.id, '2026-01', 50_00), cellValue(between.id, '2026-01', 30_00)],
    })
    const { s, out } = statementFor(t, '2026-01')
    expect(s.flow.right.lines.map((l) => [l.label, l.amount])).toEqual([['Expenses', 0], ['Moved elsewhere', 80_00], ['From what is left', 3920_00]])
    expect(topLine(s, 'out', 'moved')!.children.map((c) => [c.label, c.amount, c.chip, c.link])).toEqual([
      ['To grandma', 50_00, 'leaves the plan', undefined], ['To the other current account', 30_00, 'leaves the plan', undefined],
    ])
    expect(topLine(s, 'out', 'set-aside')!.children.map((c) => [c.label, c.amount, c.chip])).toEqual([['To Wallet', 100_00, undefined], ['Leftover', 3820_00, undefined]])
    // the row and its account are the two ends of one link
    expect(find(s, toWallet.id)!.link).toEqual({ to: [`acc:${wallet.id}`], text: 'Goes into Wallet' })
    expect(find(s, `acc:${wallet.id}`)).toMatchObject({ amount: 250_00, change: 100_00, link: { to: [toWallet.id], text: 'Filled by To Wallet' } })
    // the sums: all three leave the current accounts, none is an expense, and only what no account receives lowers net worth
    expect(out.totals['2026-01']).toMatchObject({ moved: 80_00, movedToAccounts: 100_00, cashExpense: 180_00, expensesTotal: 0, leftover: 3820_00, transfersTotal: 100_00 })
    expect(out.accounts[wallet.id].months['2026-02'].balance).toBe(350_00)
    expect(out.netWorth['2026-01']).toBe(150_00 + 4000_00 - 80_00)
    expectSound(t, months)

    // an amount below zero is money coming back out of the account: it stands under "From accounts", named after it
    const back = tables({ ...t, cells: [cellValue(salary.id, '2026-01', 4000_00), cellValue(toWallet.id, '2026-01', -40_00)] })
    const b = statementFor(back, '2026-01')
    expect(topLine(b.s, 'in', 'from-accounts')!.children.map((c) => [c.label, c.amount, c.chip])).toEqual([['From Wallet', 40_00, 'to cover the month']])
    expect(b.out.accounts[wallet.id].months['2026-01'].balance).toBe(110_00)
    expectSound(back, months)
  })

  it('lists rows without a heading when the section has no categories, and under "No category" when it has some', () => {
    const salary = row({ name: 'Salary', section: 'income' })
    const rent = row({ name: 'Rent', section: 'expense', order: 'b0' })
    const food = row({ name: 'Food', section: 'expense', order: 'b1' })
    const cells = [cellValue(salary.id, '2026-01', 3000_00), cellValue(rent.id, '2026-01', 1000_00), cellValue(food.id, '2026-01', 400_00)]
    const plain = statementFor(tables({ household: [household()], rows: [salary, rent, food], cells }), '2026-01').s
    expect(topLine(plain, 'out', 'expenses')!.children.map((c) => [c.kind, c.label])).toEqual([['row', 'Rent'], ['row', 'Food']])
    const housing = CategorySchema.parse({ id: newId(), createdAt: T0, updatedAt: T0, name: 'Housing', section: 'expense', order: 'a0' })
    const grouped = statementFor(tables({ household: [household()], categories: [housing], rows: [salary, { ...rent, categoryId: housing.id }, food], cells }), '2026-01').s
    expect(topLine(grouped, 'out', 'expenses')!.children.map((c) => [c.kind, c.label, c.amount])).toEqual([['category', 'Housing', 1000_00], ['category', 'No category', 400_00]])
    expect(topLine(grouped, 'in', 'income')!.children.map((c) => c.kind)).toEqual(['row'])
    // a category shows before it has a row, in its own place, so its first row can be added to it
    const hobbies = CategorySchema.parse({ id: newId(), createdAt: T0, updatedAt: T0, name: 'Hobbies', section: 'expense', order: 'a1' })
    const pay = CategorySchema.parse({ id: newId(), createdAt: T0, updatedAt: T0, name: 'Pay', section: 'income', order: 'a0' })
    const t = tables({ household: [household()], categories: [hobbies, housing, pay], rows: [salary, { ...rent, categoryId: housing.id }, food], cells })
    const withEmpty = statementFor(t, '2026-01').s
    expect(topLine(withEmpty, 'out', 'expenses')!.children.map((c) => [c.label, c.amount, !!c.empty, c.children.length])).toEqual([['Housing', 1000_00, false, 1], ['Hobbies', 0, true, 0], ['No category', 400_00, false, 1]])
    expect(topLine(withEmpty, 'in', 'income')!.children.map((c) => [c.label, c.amount, !!c.empty])).toEqual([['Pay', 0, true], ['No category', 3000_00, false]])
    expect(find(withEmpty, `cat:expense:${hobbies.id}`)).toMatchObject({ kind: 'category', estimate: false })
    expectSound(t, months)
  })
})

describe('the Statement, a category with an estimate', () => {
  const cat = (name: string, order: string) => CategorySchema.parse({ id: newId(), createdAt: T0, updatedAt: T0, name, section: 'expense', order })

  it('closes the category with what is not broken down yet, names the estimate, and lets the rows win', () => {
    const housing = cat('Housing', 'a0')
    const hobbies = cat('Hobbies', 'a1')
    const salary = row({ name: 'Salary', section: 'income' })
    const housingEstimate = row({ name: 'Housing – Not broken down yet', section: 'expense', kind: 'category-estimate', categoryId: housing.id, order: 'b0' })
    const rent = row({ name: 'Rent', section: 'expense', categoryId: housing.id, defaultStatus: 'committed', order: 'b1' })
    const power = row({ name: 'Electricity', section: 'expense', categoryId: housing.id, defaultStatus: 'committed', order: 'b2' })
    const hobbiesEstimate = row({ name: 'Hobbies – Not broken down yet', section: 'expense', kind: 'category-estimate', categoryId: hobbies.id, order: 'b3' })
    const t = tables({
      household: [household()], categories: [housing, hobbies], rows: [salary, housingEstimate, rent, power, hobbiesEstimate],
      cells: [
        cellValue(salary.id, '2026-01', 4000_00), cellValue(housingEstimate.id, '2026-01', 1450_00), cellValue(rent.id, '2026-01', 1100_00), cellValue(power.id, '2026-01', 90_00),
        cellValue(hobbiesEstimate.id, '2026-01', 60_00),
        // February: the rows explain Housing to the cent; March: they pass it
        cellValue(power.id, '2026-02', 350_00), cellValue(power.id, '2026-03', 440_00),
      ],
    })
    const jan = statementFor(t, '2026-01').s
    const housingLine = find(jan, `cat:expense:${housing.id}`)!
    expect(housingLine).toMatchObject({ amount: 1450_00, budget: 1450_00, estimate: true })
    // the rest comes last, whatever the rows' own order
    expect(housingLine.children.map((c) => [c.label, c.amount, !!c.estimate, c.estimateFor])).toEqual([['Rent', 1100_00, false, undefined], ['Electricity', 90_00, false, undefined], ['Not broken down yet', 260_00, true, housing.id]])
    expect(housingLine.children[2]).toMatchObject({ kind: 'row', rowId: housingEstimate.id, automatic: true, chip: 'automatic' })
    // a category that is only a name and a number counts on its own
    expect(find(jan, `cat:expense:${hobbies.id}`)).toMatchObject({ amount: 60_00, budget: 60_00, estimate: true })
    expect(find(jan, `cat:expense:${hobbies.id}`)!.empty).toBeUndefined()
    expect(topLine(jan, 'out', 'expenses')!.amount).toBe(1510_00)

    const feb = find(statementFor(t, '2026-02').s, `cat:expense:${housing.id}`)!
    expect(feb).toMatchObject({ amount: 1450_00, budget: 1450_00, estimate: false })
    expect(feb.children.map((c) => c.label)).toEqual(['Rent', 'Electricity'])

    const mar = find(statementFor(t, '2026-03').s, `cat:expense:${housing.id}`)!
    expect(mar).toMatchObject({ amount: 1540_00, budget: 1450_00 })
    expect(mar.children.map((c) => c.label)).toEqual(['Rent', 'Electricity'])
    expectSound(t, months)
  })

  it('stops counting the rest as an estimate once it is ticked, and drops an estimate whose category is gone', () => {
    const housing = cat('Housing', 'a0')
    const salary = row({ name: 'Salary', section: 'income' })
    const estimate = row({ name: 'Housing – Not broken down yet', section: 'expense', kind: 'category-estimate', categoryId: housing.id, order: 'b0' })
    const base = { household: [household()], rows: [salary, estimate], cells: [cellValue(salary.id, '2026-01', 4000_00), { ...cellValue(estimate.id, '2026-01', 500_00), markedDone: true }] }
    const ticked = statementFor(tables({ ...base, categories: [housing] }), '2026-01').s
    expect(find(ticked, `cat:expense:${housing.id}`)).toMatchObject({ amount: 500_00, estimate: false })
    expect(find(ticked, `cat:expense:${housing.id}`)!.children[0]).toMatchObject({ label: 'Not broken down yet', status: 'done', estimate: false })
    const gone = tables({ ...base, categories: [{ ...housing, deletedAt: T0 }] })
    const orphan = statementFor(gone, '2026-01').s
    expect(topLine(orphan, 'out', 'expenses')).toMatchObject({ amount: 0, children: [] })
    expectSound(gone, months)
  })
})

describe('the Statement, the position', () => {
  function world(goals: Goal[] = []) {
    const main = account({ name: 'Main', type: 'checking', openingBalance: 1200_00, tracked: false })
    const savings = account({ name: 'Savings', type: 'savings', openingBalance: 8000_00, order: 'a1' })
    const fund = account({ name: 'Fund', type: 'investment', openingBalance: 5000_00, order: 'a2' })
    const visa = account({ name: 'Visa', type: 'credit-card', openingBalance: 1200_00, card: { cardMode: 'lump' }, order: 'a3' })
    const loan = account({ name: 'Car loan', type: 'loan', openingBalance: 8400_00, order: 'a4' })
    const travel = pool({ name: 'Travel', accountId: savings.id, openingBalance: 2000_00 })
    const salary = row({ name: 'Salary', section: 'income' })
    const rent = row({ name: 'Rent', section: 'expense', order: 'b0' })
    const trip = row({ name: 'Trip', section: 'expense', defaultFundedBy: poolRef(travel.id), order: 'b1' })
    const payLoan = row({ name: 'Car loan payment', section: 'expense', kind: 'debt-payment', accountId: loan.id, order: 'b2' })
    const payVisa = row({ name: 'Pay Visa', section: 'expense', kind: 'card-payment', accountId: visa.id, order: 'b3' })
    const toSavings = row({ name: 'To savings', section: 'transfer', kind: 'to-savings', accountId: savings.id, order: 'c0' })
    const toFund = row({ name: 'To fund', section: 'transfer', kind: 'to-investment', accountId: fund.id, order: 'c1' })
    const fill = row({ name: 'To Travel', section: 'transfer', kind: 'pool-allocation', accountId: savings.id, order: 'c2' })
    const t = tables({
      household: [household()], accounts: [main, savings, fund, visa, loan], pools: [{ ...travel, allocationRowId: fill.id }], goals,
      rows: [salary, rent, trip, payLoan, payVisa, toSavings, toFund, fill],
      cells: [
        cellValue(salary.id, '2026-01', 5400_00), cellValue(rent.id, '2026-01', 3350_00), cellValue(trip.id, '2026-01', 300_00), cellValue(payLoan.id, '2026-01', 350_00),
        cellValue(payVisa.id, '2026-01', 120_00), cellValue(toFund.id, '2026-01', 400_00), cellValue(fill.id, '2026-01', 150_00),
      ],
    })
    return { t, main, savings, fund, visa, loan, travel }
  }

  it('lists what there is on the left and whose it is on the right, with the month\'s change beside each', () => {
    const { t, savings, fund, visa, loan, travel } = world()
    const { s } = statementFor(t, '2026-01')
    // the rest: 5400 − 3350 − 350 − 120 − 400 − 150 = 1030
    // the main account's line, then a heading per kind of account with its own sum; a kind there is none of has none
    expect(s.position.left.lines.map((l) => [l.kind, l.label, l.amount, l.change])).toEqual([
      ['account', 'Main', 1200_00, 0], ['group', 'Savings accounts', 8880_00, 880_00], ['group', 'Investment accounts', 5400_00, 400_00],
    ])
    expect(topLine(s, 'assets', 'main')).toMatchObject({ accountKind: 'main account' })
    expect(topLine(s, 'assets', 'savings-accounts')!.children.map((c) => [c.label, c.amount, c.change])).toEqual([['Savings', 8880_00, 880_00]])
    expect(topLine(s, 'assets', 'investment-accounts')!.children.map((c) => [c.label, c.amount, c.change])).toEqual([['Fund', 5400_00, 400_00]])
    expect(topLine(s, 'assets', 'other-assets')).toBeUndefined()
    expect(find(s, `acc:${savings.id}`)).toMatchObject({ open: true })
    expect(find(s, `acc:${savings.id}`)!.children.map((c) => [c.kind, c.label, c.amount, c.change])).toEqual([['pool', 'Travel', 1850_00, -150_00], ['figure', 'Not set aside', 7030_00, 1030_00]])
    expect(find(s, `acc:${fund.id}`)!.children).toEqual([])
    // the loan and the card each fall by their payment
    expect(s.position.right.lines.map((l) => [l.label, l.amount, l.change])).toEqual([['Debts', 9130_00, -470_00], ['Net worth', 6350_00, 1750_00]])
    expect(topLine(s, 'claims', 'debts')!.children.map((c) => [c.accountId, c.amount, c.change])).toEqual([[visa.id, 1080_00, -120_00], [loan.id, 8050_00, -350_00]])
    expect(topLine(s, 'claims', 'net-worth')!.children.map((c) => [c.label, c.amount, c.change, !!c.balancing])).toEqual([['Set aside', 1850_00, -150_00, false], ['Free', 4500_00, 1900_00, true]])
    expect([s.position.left.total, s.position.right.total, s.position.left.change, s.position.right.change]).toEqual([15480_00, 15480_00, 1280_00, 1280_00])
    // the month's result is what net worth gained: 5400 in, and 3650 spent (the rent and the trip; paying a debt down costs net worth nothing)
    expect(topLine(s, 'claims', 'net-worth')!.change).toBe(5400_00 - 3650_00)
    expect(find(s, `pool:${travel.id}`)!.goals).toBeUndefined()
    expectSound(t, months)
  })

  it('links a row to the account it fills or pays off, and the account back to its rows', () => {
    const { t, savings, fund, visa, loan, travel } = world()
    const { s } = statementFor(t, '2026-01')
    const rowNamed = (name: string) => t.rows.find((r) => r.name === name)!
    const payLoan = rowNamed('Car loan payment')
    expect(find(s, payLoan.id)!.link).toEqual({ to: [`acc:${loan.id}`], text: 'Pays off Car loan' })
    expect(find(s, `acc:${loan.id}`)!.link).toEqual({ to: [payLoan.id], text: 'Paid off by Car loan payment' })
    // a card is paid off by its row as a loan is
    expect(find(s, rowNamed('Pay Visa').id)!.link).toEqual({ to: [`acc:${visa.id}`], text: 'Pays off Visa' })
    expect(find(s, `acc:${visa.id}`)!.link).toEqual({ to: [rowNamed('Pay Visa').id], text: 'Paid off by Pay Visa' })
    expect(find(s, rowNamed('To fund').id)!.link).toEqual({ to: [`acc:${fund.id}`], text: 'Goes into Fund' })
    expect(find(s, `acc:${fund.id}`)!.link).toEqual({ to: [rowNamed('To fund').id], text: 'Filled by To fund' })
    // a virtual account is the other end of the row that fills it, not the savings account that holds it
    expect(find(s, rowNamed('To Travel').id)!.link).toEqual({ to: [`pool:${travel.id}`], text: 'Fills Travel' })
    expect(find(s, `pool:${travel.id}`)!.link).toEqual({ to: [rowNamed('To Travel').id], text: 'Filled by To Travel' })
    expect(find(s, rowNamed('To savings').id)!.link).toEqual({ to: [`acc:${savings.id}`], text: 'Goes into Savings' })
    expect(find(s, `acc:${savings.id}`)!.link).toEqual({ to: [rowNamed('To savings').id], text: 'Filled by To savings' })
    // a row that names no account of the lower half has no other end
    for (const name of ['Salary', 'Rent', 'Trip']) expect(find(s, rowNamed(name).id)!.link, name).toBeUndefined()
    expect(find(s, 'main')!.link).toBeUndefined()
  })

  it('says which way the money goes: a month that overruns and a row taken by hand both come from the account', () => {
    const savings = account({ name: 'Savings', type: 'savings', openingBalance: 8000_00 })
    const salary = row({ name: 'Salary', section: 'income' })
    const rent = row({ name: 'Rent', section: 'expense', order: 'b0' })
    const toSavings = row({ name: 'To savings', section: 'transfer', kind: 'to-savings', accountId: savings.id, order: 'c0' })
    const repair = row({ name: 'Car repair', section: 'transfer', kind: 'from-savings', accountId: savings.id, order: 'c1' })
    const t = tables({
      household: [household()], accounts: [savings], rows: [salary, rent, toSavings, repair],
      cells: [cellValue(salary.id, '2026-01', 1000_00), cellValue(rent.id, '2026-01', 1900_00), cellValue(repair.id, '2026-01', 400_00)],
    })
    const { s } = statementFor(t, '2026-01')
    // 1,000 in and 400 taken, 1,900 out: the rest row covers 500 out of savings this month
    expect(find(s, toSavings.id)).toMatchObject({ label: 'From Savings', amount: 500_00, link: { to: [`acc:${savings.id}`], text: 'Comes from Savings' } })
    expect(find(s, repair.id)!.link).toEqual({ to: [`acc:${savings.id}`], text: 'Comes from Savings' })
    expect(find(s, `acc:${savings.id}`)!.link).toEqual({ to: [repair.id, toSavings.id], text: 'Money taken by Car repair, To savings' })
    expectSound(t, months)
  })

  it('leaves the link open on a loan or card that never had a payment row, and only there', () => {
    const loan = account({ name: 'Car loan', type: 'loan', openingBalance: 8400_00 })
    const visa = account({ name: 'Visa', type: 'credit-card', openingBalance: 100_00, card: { cardMode: 'itemized' }, order: 'a1' })
    const old = account({ name: 'Old loan', type: 'loan', openingBalance: 50_00, order: 'a2' })
    const gone = account({ name: 'Closed card', type: 'credit-card', openingBalance: 0, archivedMonth: '2026-02', order: 'a3' })
    const salary = row({ name: 'Salary', section: 'income' })
    // its payments stopped: the row is archived, and the loan is not asked for another
    const paid = row({ name: 'Old loan payment', section: 'expense', kind: 'debt-payment', accountId: old.id, archivedMonth: '2026-01', order: 'b0' })
    const t = tables({ household: [household()], accounts: [loan, visa, old, gone], rows: [salary, paid], cells: [cellValue(salary.id, '2026-01', 1000_00)] })
    const { s } = statementFor(t, '2026-01')
    expect(find(s, `acc:${loan.id}`)!.link).toEqual({ to: [], text: 'No row pays off Car loan yet', open: true })
    expect(find(s, `acc:${visa.id}`)!.link).toEqual({ to: [], text: 'No row pays off Visa yet', open: true })
    expect(find(s, `acc:${old.id}`)!.link).toBeUndefined()
    expect(find(s, `acc:${gone.id}`)!.link).toBeUndefined()
  })

  it('gives an archived row no line before its first amount, and one that never had any amount its empty line', () => {
    const fee = row({ name: 'Fee', section: 'expense', archivedMonth: '2026-03', order: 'b0' })
    const never = row({ name: 'Never used', section: 'expense', archivedMonth: '2026-03', order: 'b1' })
    const open = row({ name: 'Still open', section: 'expense', order: 'b2' })
    const t = tables({ household: [household()], rows: [fee, never, open], cells: [cellValue(fee.id, '2026-02', 80_00), cellValue(open.id, '2026-02', 10_00)] })
    const shown = (m: MonthKey) => [fee, never, open].filter((r) => find(statementFor(t, m).s, r.id)).map((r) => r.name)
    expect(shown('2026-01')).toEqual(['Never used', 'Still open'])
    expect(shown('2026-02')).toEqual(['Fee', 'Never used', 'Still open'])
    expect(shown('2026-03')).toEqual(['Still open'])
    expectSound(t, months)
  })

  it('groups what the household has by kind: savings, investments and other assets, in their own order inside each', () => {
    const one = account({ name: 'One', type: 'checking', tracked: false })
    const two = account({ name: 'Two', type: 'joint', openingBalance: 40_00, tracked: false, order: 'a1' })
    const deposit = account({ name: 'Deposit', type: 'other-asset', openingBalance: 900_00, order: 'a2' })
    const rainy = account({ name: 'Rainy day', type: 'savings', openingBalance: 3000_00, order: 'a3' })
    const fund = account({ name: 'Fund', type: 'investment', openingBalance: 5000_00, order: 'a4' })
    const instant = account({ name: 'Instant', type: 'savings', openingBalance: 1000_00, order: 'a5' })
    const t = tables({ household: [household()], accounts: [one, two, deposit, rainy, fund, instant], rows: [], cells: [] })
    const { s } = statementFor(t, '2026-01')
    // the main account's line is named after it; an other current account stands among the other assets (rule B9)
    expect(topLine(s, 'assets', 'main')).toMatchObject({ label: 'One', accountKind: 'main account' })
    expect(s.position.left.lines.slice(1).map((l) => [l.id, l.label, l.amount, l.children.map((c) => c.label)])).toEqual([
      ['savings-accounts', 'Savings accounts', 4000_00, ['Rainy day', 'Instant']],
      ['investment-accounts', 'Investment accounts', 5000_00, ['Fund']],
      ['other-assets', 'Other assets', 940_00, ['Two', 'Deposit']],
    ])
    expect(find(s, `acc:${two.id}`)).toMatchObject({ accountKind: 'current account' })
    expect(s.position.left.lines.slice(1).every((l) => l.kind === 'group' && l.open === true)).toBe(true)
    expect(s.position.left.total).toBe(9940_00)
    expect(s.position.difference).toBe(0)
    expectSound(t, months)
  })

  it('puts a goal on the line it measures', () => {
    const w = world()
    const goals = [
      goal({ name: 'Trip of a lifetime', kind: 'pool-balance', poolId: w.travel.id, target: 10000_00 }),
      goal({ name: 'Card cleared', kind: 'pay-off', accountId: w.visa.id, targetMonth: '2026-02' }),
      goal({ name: 'Rainy day', kind: 'account-balance', accountId: w.savings.id, target: 9000_00 }),
      goal({ name: 'Comfortable', kind: 'net-worth', target: 20000_00 }),
    ]
    const { s } = statementFor({ ...w.t, goals }, '2026-01')
    expect(find(s, `pool:${w.travel.id}`)!.goals!.map((g) => [g.goal.name, g.current, g.target])).toEqual([['Trip of a lifetime', 1850_00, 10000_00]])
    expect(find(s, `acc:${w.visa.id}`)!.goals!.map((g) => [g.goal.name, g.current, g.startValue, g.status])).toEqual([['Card cleared', 1080_00, 1200_00, 'late']])
    expect(find(s, `acc:${w.savings.id}`)!.goals!.map((g) => g.goal.name)).toEqual(['Rainy day'])
    expect(topLine(s, 'claims', 'net-worth')!.goals!.map((g) => g.goal.name)).toEqual(['Comfortable'])
    expect(find(s, `acc:${w.fund.id}`)!.goals).toBeUndefined()
  })

  it('marks an account and a virtual account that are archived, so nothing new is started on their lines', () => {
    const w = world()
    const t = { ...w.t, accounts: w.t.accounts.map((a) => (a.id === w.fund.id ? { ...a, archivedMonth: '2026-03' } : a)), pools: w.t.pools.map((p) => (p.id === w.travel.id ? { ...p, archivedMonth: '2026-03' } : p)) }
    // January is before both were archived: their lines still show, marked
    const { s } = statementFor(t, '2026-01')
    expect(find(s, `acc:${w.fund.id}`)).toMatchObject({ archived: true })
    expect(find(s, `pool:${w.travel.id}`)).toMatchObject({ archived: true })
    expect(find(s, `acc:${w.savings.id}`)!.archived).toBeUndefined()
  })

  it('shows a foreign account in the household currency with its own balance beside it', () => {
    const usd = account({ name: 'Dollar savings', type: 'savings', currency: 'USD', openingBalance: 1000_00 })
    const t = tables({ household: [household()], accounts: [usd], fxRates: [fx('USD/EUR', '2026-01', 0.9), fx('USD/EUR', '2026-02', 0.8)] })
    const jan = statementFor(t, '2026-01').s
    expect(find(jan, `acc:${usd.id}`)).toMatchObject({ amount: 900_00, change: 0, native: { amount: 1000_00, currency: 'USD' } })
    // nothing moved in February; the rate did
    expect(find(statementFor(t, '2026-02').s, `acc:${usd.id}`)).toMatchObject({ amount: 800_00, change: -100_00 })
    const noRate = statementFor({ ...t, fxRates: [] }, '2026-01').s
    expect(find(noRate, `acc:${usd.id}`)).toMatchObject({ missingRate: true, amount: 1000_00 })
  })

  it('marks a balance someone entered, and how far it is from the plan', () => {
    const savings = account({ name: 'Savings', type: 'savings', openingBalance: 1000_00 })
    const visa = account({ name: 'Visa', type: 'credit-card', openingBalance: 300_00, card: { cardMode: 'lump' }, order: 'a1' })
    const usd = account({ name: 'Dollars', type: 'savings', currency: 'USD', openingBalance: 500_00, order: 'a2' })
    const t = tables({
      household: [household()], accounts: [savings, visa, usd], fxRates: [fx('USD/EUR', '2026-01', 0.9)],
      accountMonths: [actual(savings.id, '2026-01', 1000_00), actual(visa.id, '2026-01', 700_00), actual(usd.id, '2026-01', 600_00)],
    })
    const jan = statementFor(t, '2026-01').s
    // entered and equal to the plan: nothing to explain (a savings account cannot tell that case from no entry)
    expect(find(jan, `acc:${savings.id}`)).toMatchObject({ amount: 1000_00, change: 0 })
    expect(find(jan, `acc:${savings.id}`)!.adjustment).toBeUndefined()
    // a card that records only its payments: the new debt arrives with the entered balance
    expect(find(jan, `acc:${visa.id}`)).toMatchObject({ amount: 700_00, change: 400_00, entered: true, adjustment: 400_00 })
    // another currency: the difference is told in the household currency
    expect(find(jan, `acc:${usd.id}`)).toMatchObject({ amount: 540_00, entered: true, adjustment: 90_00 })
    // the month after carries on from the real number, with nothing entered
    const feb = statementFor(t, '2026-02').s
    expect(find(feb, `acc:${visa.id}`)).toMatchObject({ amount: 700_00, change: 0 })
    expect(find(feb, `acc:${visa.id}`)!.entered).toBeUndefined()
    expectSound(t, months)
  })

  it('has nothing to say about a month the engine did not compute', () => {
    const t = tables({ household: [household()] })
    expect(buildStatement(t, computeEngine({ tables: t, months }), '2027-01')).toBeNull()
    expect(buildStatement(tables({}), computeEngine({ tables: tables({}), months }), '2026-01')).toBeNull()
  })
})

describe('the Statement, a row on a schedule', () => {
  const schedule = (over: Record<string, unknown>) => RecurringItemSchema.parse({ id: newId(), createdAt: T0, updatedAt: T0, amount: 100, startMonth: '2026-01', ...over })
  const posted = (t: Tables) => applyMutations(t, planRecurringPosts(t, months))

  it('says so in every month: with its amount where it lands, and with the next month where it does not', () => {
    const insurance = row({ name: 'Car insurance', section: 'expense' })
    const plain = row({ name: 'Groceries', section: 'expense' })
    const t = posted(tables({
      household: [household()], rows: [insurance, plain], cells: [cellValue(plain.id, '2026-01', 5000)],
      recurringItems: [schedule({ name: 'Car insurance', rowId: insurance.id, amount: 48000, cadence: { intervalMonths: 12, anchorMonth: 2 } })],
    }))
    const january = find(statementFor(t, '2026-01').s, insurance.id)!
    // nothing lands: the line is grey and shows what comes and when, and that amount is in no sum
    expect(january).toMatchObject({ empty: true, amount: 0, scheduled: true, repeats: 'Every year (Feb)', nextDue: '2026-02', resting: true, upcoming: { amount: 48000, currency: 'EUR' }, children: [] })
    const february = find(statementFor(t, '2026-02').s, insurance.id)!
    expect(february).toMatchObject({ amount: 48000, scheduled: true, repeats: 'Every year (Feb)' })
    expect(february.empty).toBeFalsy()
    expect([february.nextDue, february.resting, february.upcoming]).toEqual([undefined, undefined, undefined])
    expect(find(statementFor(t, '2026-03').s, insurance.id)).toMatchObject({ empty: true, scheduled: true, nextDue: '2027-02', resting: true })
    expectSound(t, months)
    // a row whose amount simply carries on is not on a schedule
    const groceries = find(statementFor(t, '2026-02').s, plain.id)!
    expect(groceries.scheduled).toBeUndefined()
    expect(groceries.nextDue).toBeUndefined()
  })

  it('a row with several says how many repeat, and each item its own rhythm; one that has ended says nothing', () => {
    const insurances = row({ name: 'Insurance & tax', section: 'expense' })
    const old = row({ name: 'Old contract', section: 'expense' })
    const t = posted(tables({
      household: [household()], rows: [insurances, old],
      recurringItems: [
        schedule({ name: 'Liability', rowId: insurances.id, amount: 1200 }),
        schedule({ name: 'Legal', rowId: insurances.id, amount: 3000, cadence: { intervalMonths: 3, anchorMonth: 1 } }),
        schedule({ name: 'Old contract', rowId: old.id, endMonth: '2026-01' }),
      ],
    }))
    const january = find(statementFor(t, '2026-01').s, insurances.id)!
    expect(january).toMatchObject({ amount: 4200, scheduled: true, repeats: '2 items repeat' })
    expect(january.children.map((c) => [c.label, c.scheduled, c.repeats])).toEqual([['Liability', true, 'Every month'], ['Legal', true, 'Every 3 months (Jan, Apr, Jul, Oct)']])
    // one item lands in February: the other is listed under the row all the same, grey, with what it brings and when
    const february = find(statementFor(t, '2026-02').s, insurances.id)!
    expect(february).toMatchObject({ amount: 1200, scheduled: true })
    expect(february.resting).toBeUndefined()
    expect(february.children.map((c) => [c.label, c.amount, c.empty ?? false, c.resting ?? false, c.upcoming?.amount, c.nextDue])).toEqual([
      ['Liability', 1200, false, false, undefined, undefined], ['Legal', 0, true, true, 3000, '2026-04'],
    ])
    // the grey line is no item of the month: nothing to tick, and it opens its row
    expect(february.children[1]).toMatchObject({ kind: 'item', scheduled: true, repeats: 'Every 3 months (Jan, Apr, Jul, Oct)', rowId: insurances.id })
    expect(february.children[1].itemId).toBeUndefined()
    expect(find(statementFor(t, '2026-01').s, old.id)).toMatchObject({ amount: 100, scheduled: true })
    const after = find(statementFor(t, '2026-02').s, old.id)!
    expect(after.scheduled).toBeUndefined()
    expect(after.nextDue).toBeUndefined()
    expectSound(t, months)
  })

  it('a row with nothing this month and several schedules opens to them, and shows what the next month brings', () => {
    const car = row({ name: 'Car', section: 'expense' })
    const t = posted(tables({
      household: [household()], rows: [car],
      recurringItems: [
        schedule({ name: 'Insurance', rowId: car.id, amount: 48000, cadence: { intervalMonths: 12, anchorMonth: 3 } }),
        schedule({ name: 'Tax', rowId: car.id, amount: 9000, cadence: { intervalMonths: 12, anchorMonth: 3 } }),
        schedule({ name: 'Inspection', rowId: car.id, amount: 12000, cadence: { intervalMonths: 12, anchorMonth: 2 } }),
      ],
    }))
    const january = find(statementFor(t, '2026-01').s, car.id)!
    expect(january).toMatchObject({ empty: true, resting: true, repeats: '3 items repeat', nextDue: '2026-02', upcoming: { amount: 12000 } })
    expect(january.children.map((c) => [c.label, c.nextDue, c.upcoming?.amount])).toEqual([['Insurance', '2026-03', 48000], ['Tax', '2026-03', 9000], ['Inspection', '2026-02', 12000]])
    // February brings one of them; March the other two, together
    expect(find(statementFor(t, '2026-02').s, car.id)).toMatchObject({ amount: 12000 })
    expect(find(statementFor(t, '2026-03').s, car.id)!.children.map((c) => [c.label, c.amount, c.resting ?? false])).toEqual([['Insurance', 48000, false], ['Tax', 9000, false], ['Inspection', 0, true]])
    expectSound(t, months)
  })
})

describe('expenses that come straight out of an account', () => {
  function world() {
    const savings = account({ name: 'Savings', type: 'savings', openingBalance: 5000_00, order: 'a0' })
    const rainy = account({ name: 'Rainy day', type: 'savings', openingBalance: 3000_00, order: 'a1' })
    const fund = account({ name: 'Dollar fund', type: 'investment', currency: 'USD', openingBalance: 10_000_00, order: 'a2' })
    const deposit = account({ name: 'Rental deposit', type: 'other-asset', openingBalance: 2000_00, order: 'a3' })
    const salary = row({ name: 'Salary', section: 'income', order: 'a0' })
    const school = row({ name: 'School', section: 'expense', order: 'b0' })
    const boiler = row({ name: 'Boiler', section: 'expense', order: 'b1' })
    const trip = row({ name: 'Trip', section: 'expense', currency: 'USD', order: 'b2' })
    const toSavings = row({ name: 'To savings', section: 'transfer', kind: 'to-savings', accountId: savings.id, order: 'c0' })
    return { savings, rainy, fund, deposit, salary, school, boiler, trip, toSavings }
  }

  it('says under "From accounts" which account paid what, one line per account in the accounts\' own order', () => {
    const w = world()
    const t = tables({
      household: [household()], accounts: [w.savings, w.rainy, w.fund, w.deposit], rows: [w.salary, w.school, w.boiler, w.trip, w.toSavings],
      fxRates: [fx('USD/EUR', '2026-01', 0.9137), fx('USD/EUR', '2026-02', 0.88)],
      cells: [
        cellValue(w.salary.id, '2026-01', 3000_00),
        cellItems(w.school.id, '2026-01', [{ label: 'Term fee', amount: 700_00, fundedBy: accountRef(w.rainy.id) }, { label: 'Books', amount: 45_50 }]),
        cellItems(w.boiler.id, '2026-01', [{ label: 'Boiler', amount: 400_00, fundedBy: accountRef(w.deposit.id) }, { label: 'Fitting', amount: 150_00, fundedBy: accountRef(w.rainy.id) }]),
        cellItems(w.trip.id, '2026-01', [{ label: 'Flights', amount: 333_33, fundedBy: accountRef(w.fund.id) }, { label: 'Hotel', amount: 111_11, fundedBy: accountRef(w.fund.id) }]),
      ],
    })
    const { s, out } = statementFor(t, '2026-01')
    const tripBase = out.cells[`${w.trip.id}|2026-01`].funding.accounts[w.fund.id]
    expect(calculatedOf(s).map((c) => [c.id, c.label, c.accountKind, c.amount, c.calculated, c.paidFor])).toEqual([
      [`src:acc:${w.rainy.id}`, 'From Rainy day', undefined, 850_00, true, ['School', 'Boiler']],
      [`src:acc:${w.fund.id}`, 'From Dollar fund', undefined, tripBase, true, ['Trip']],
      [`src:acc:${w.deposit.id}`, 'From Rental deposit', undefined, 400_00, true, ['Boiler']],
    ])
    // each expense is there in full, whatever paid it
    const lineOf = (name: string) => all(s).find((l) => l.kind === 'row' && l.label === name)!
    expect([lineOf('School').amount, lineOf('Boiler').amount, lineOf('Trip').amount]).toEqual([745_50, 550_00, tripBase])
    // only the books came out of the month: the rest goes to savings as if nothing else had been bought
    expect(out.totals['2026-01'].toSavings).toBe(3000_00 - 45_50)
    // and each account is lower by what it paid, the fund in its own currency
    expect(find(s, `acc:${w.rainy.id}`)).toMatchObject({ amount: 3000_00 - 850_00, change: -850_00 })
    expect(find(s, `acc:${w.deposit.id}`)).toMatchObject({ amount: 2000_00 - 400_00, change: -400_00 })
    expect(find(s, `acc:${w.fund.id}`)!.native).toEqual({ amount: 10_000_00 - 444_44, currency: 'USD' })
    expectSound(t, months)
  })

  it('balances with a savings account kept in another currency: what moves it arrives converted', () => {
    const dollars = account({ name: 'Dollar savings', type: 'savings', currency: 'USD', openingBalance: 1000_00 })
    const travel = pool({ name: 'Travel', accountId: dollars.id, openingBalance: 100_00 })
    const salary = row({ name: 'Salary', section: 'income', order: 'a0' })
    const boiler = row({ name: 'Boiler', section: 'expense', order: 'b0' })
    const trips = row({ name: 'Trips', section: 'expense', defaultFundedBy: poolRef(travel.id), order: 'b1' })
    const toSavings = row({ name: 'To savings', section: 'transfer', kind: 'to-savings', accountId: dollars.id, order: 'c0' })
    const fill = row({ name: 'To Travel', section: 'transfer', kind: 'pool-allocation', accountId: dollars.id, order: 'c1' })
    const repair = row({ name: 'Car repair', section: 'transfer', kind: 'from-savings', accountId: dollars.id, order: 'c2' })
    travel.allocationRowId = fill.id
    const t = tables({
      household: [household()], accounts: [dollars], pools: [travel], rows: [salary, boiler, trips, toSavings, fill, repair],
      fxRates: [fx('USD/EUR', '2026-01', 0.9), fx('USD/EUR', '2026-02', 0.8), fx('USD/EUR', '2026-03', 0.95)],
      cells: [
        cellValue(salary.id, '2026-01', 3000_00), cellValue(fill.id, '2026-01', 90_00), cellValue(trips.id, '2026-01', 45_00),
        cellItems(boiler.id, '2026-01', [{ label: 'Boiler', amount: 180_00, fundedBy: 'savings' }, { label: 'Fitting', amount: 60_00 }]),
        cellValue(boiler.id, '2026-02', 0), cellValue(repair.id, '2026-02', 400_00), cellValue(repair.id, '2026-03', 0),
      ],
    })
    const { s, out } = statementFor(t, '2026-01')
    // the rest of January: 3,000 − 60 (the fitting) − 90 set aside = 2,850 euros, which are 3,166.67 dollars
    expect(out.totals['2026-01'].toSavings).toBe(2850_00)
    // + 100 dollars set aside − 50 for the trip − 200 for the boiler
    const balance = 1000_00 + 3166_67 + 100_00 - 50_00 - 200_00
    expect(find(s, `acc:${dollars.id}`)).toMatchObject({ amount: Math.round(balance * 0.9), native: { amount: balance, currency: 'USD' } })
    // the virtual account inside it is in dollars too (rule X14): 100 + 100 set aside − 50 for the trip, shown in euros
    expect(find(s, `pool:${travel.id}`)).toMatchObject({ amount: Math.round(150_00 * 0.9), native: { amount: 150_00, currency: 'USD' } })
    // February: 400 euros taken out by hand are 500 dollars at that month's rate
    expect(out.accounts[dollars.id].months['2026-02'].outflow).toBe(500_00 + Math.round(45_00 / 0.8))
    expectSound(t, months)
  })

  it('counts the old "Savings balance" with the account it has always come out of', () => {
    const w = world()
    const cells = [
      cellValue(w.salary.id, '2026-01', 3000_00),
      cellItems(w.school.id, '2026-01', [{ label: 'Term fee', amount: 700_00, fundedBy: 'savings' }]),
      cellItems(w.boiler.id, '2026-01', [{ label: 'Boiler', amount: 400_00, fundedBy: accountRef(w.savings.id) }, { label: 'Fitting', amount: 50_00, fundedBy: 'savings' }]),
    ]
    const t = tables({ household: [household()], accounts: [w.savings, w.rainy], rows: [w.salary, w.school, w.boiler, w.toSavings], cells })
    const { s } = statementFor(t, '2026-01')
    expect(calculatedOf(s).map((c) => [c.label, c.accountKind, c.amount, c.children.map((n) => [n.label, n.amount])])).toEqual([
      ['From Savings', undefined, 1150_00, [['School', 700_00], ['Boiler', 450_00]]],
    ])
    expectSound(t, months)
    // a household without a savings account has no account to name
    const bare = tables({ household: [household()], rows: [w.salary, w.school], cells: cells.slice(0, 2) })
    expect(calculatedOf(statementFor(bare, '2026-01').s).map((c) => [c.id, c.label, c.amount])).toEqual([['src:savings', 'From savings', 700_00]])
    expectSound(bare, months)
  })
})

describe('a debt\'s line says what its month did, and a card asks for its statement', () => {
  const parts = (s: Statement, id: string) => find(s, `acc:${id}`)!.children.map((c) => [c.kind, c.label, c.amount])
  function carried(over: { accounts?: Partial<Tables['accounts'][number]>; actuals?: Array<[string, number]> } = {}) {
    const card = account({ name: 'Card', type: 'credit-card', openingBalance: 94_000_00, ...over.accounts })
    const salary = row({ name: 'Salary', section: 'income' })
    const groceries = row({ name: 'Groceries', section: 'expense', order: 'a1' })
    const pay = row({ name: 'Card – Payment', section: 'expense', kind: 'card-payment', accountId: card.id, order: 'a2' })
    const t = tables({
      household: [household()], accounts: [card], rows: [salary, groceries, pay],
      cells: [cellValue(salary.id, '2026-01', 40_000_00), cellValue(groceries.id, '2026-01', 12_000_00), cellValue(pay.id, '2026-01', 5_000_00)],
      accountMonths: (over.actuals ?? []).map(([m, v]) => actual(card.id, m, v)),
    })
    return { t, card, pay }
  }

  it('what was owed at the start and what was paid add up to what is owed; a typed figure adds "Not in the plan"', () => {
    const { t, card } = carried()
    expect(parts(statementFor(t, '2026-01').s, card.id)).toEqual([['note', 'At the start of the month', 94_000_00], ['note', 'Paid', -5_000_00]])
    expect(parts(statementFor(t, '2026-02').s, card.id)).toEqual([['note', 'At the start of the month', 89_000_00], ['note', 'Paid', -5_000_00]])
    expectSound(t, months)
    // the statement at the start of February says 96,300: January ended on it, 7,300 over what the plan worked out
    const typed = carried({ actuals: [['2026-01', 96_300_00]] })
    const january = statementFor(typed.t, '2026-01').s
    expect(find(january, `acc:${typed.card.id}`)).toMatchObject({ amount: 96_300_00, change: 2_300_00, entered: true, adjustment: 7_300_00 })
    expect(parts(january, typed.card.id)).toEqual([['note', 'At the start of the month', 94_000_00], ['note', 'Paid', -5_000_00], ['note', 'Not in the plan', 7_300_00]])
    expect(parts(statementFor(typed.t, '2026-02').s, typed.card.id)).toEqual([['note', 'At the start of the month', 96_300_00], ['note', 'Paid', -5_000_00]])
    expectSound(typed.t, months)
  })

  it('a loan has the same parts; a month in which nothing happened has none; money drawn again says so', () => {
    const loan = carried({ accounts: { type: 'loan' } })
    expect(parts(statementFor(loan.t, '2026-01').s, loan.card.id)).toEqual([['note', 'At the start of the month', 94_000_00], ['note', 'Paid', -5_000_00]])
    const quiet = { ...loan.t, cells: loan.t.cells.filter((c) => c.rowId !== loan.pay.id) }
    expect(parts(statementFor(quiet, '2026-01').s, loan.card.id)).toEqual([])
    const drawn = { ...loan.t, cells: loan.t.cells.map((c) => (c.rowId === loan.pay.id ? { ...c, value: -1_000_00 } : c)) }
    expect(parts(statementFor(drawn, '2026-01').s, loan.card.id)).toEqual([['note', 'At the start of the month', 94_000_00], ['note', 'Drawn again', 1_000_00]])
    expectSound(drawn, months)
  })

  it('a debt in another currency has no parts: they would not add up in the household\'s', () => {
    const { t, card } = carried({ accounts: { currency: 'USD' } })
    const rated = { ...t, fxRates: [fx('EUR/USD', '2026-01', 1.1), fx('EUR/USD', '2026-02', 1.2), fx('EUR/USD', '2026-03', 1.25)] }
    expect(parts(statementFor(rated, '2026-02').s, card.id)).toEqual([])
    expectSound(rated, months)
  })

  describe('"not checked against the statement"', () => {
    const noteOf = (t: Tables, card: { id: string }, m: MonthKey, today: MonthKey) => find(buildStatement(t, computeEngine({ tables: t, months }), m, today)!, `acc:${card.id}`)!.note

    it('stands on a tracked card in the current month until a figure is typed for its start or its end', () => {
      const { t, card } = carried()
      expect(noteOf(t, card, '2026-02', '2026-02')).toBe('not checked against the statement')
      // the start of February is the end of January
      const start = carried({ actuals: [['2026-01', 96_300_00]] })
      expect(noteOf(start.t, start.card, '2026-02', '2026-02')).toBeUndefined()
      const end = carried({ actuals: [['2026-02', 90_000_00]] })
      expect(noteOf(end.t, end.card, '2026-02', '2026-02')).toBeUndefined()
      // a figure typed two months back says nothing about this month
      const old = carried({ actuals: [['2026-01', 96_300_00]] })
      expect(noteOf(old.t, old.card, '2026-03', '2026-03')).toBe('not checked against the statement')
    })

    it('stands in no other month, on no loan, and not in the card\'s first month: that starts on the amount typed in its form', () => {
      const { t, card } = carried()
      expect(noteOf(t, card, '2026-02', '2026-03')).toBeUndefined()
      expect(noteOf(t, card, '2026-03', '2026-02')).toBeUndefined()
      expect(noteOf(t, card, '2026-01', '2026-01')).toBeUndefined()
      const loan = carried({ accounts: { type: 'loan' } })
      expect(noteOf(loan.t, loan.card, '2026-02', '2026-02')).toBeUndefined()
    })

    it('reads what is stored, not the months the engine was asked for', () => {
      const { t, card } = carried({ actuals: [['2026-01', 96_300_00]] })
      const out = computeEngine({ tables: t, months: ['2026-02'] })
      expect(find(buildStatement(t, out, '2026-02', '2026-02')!, `acc:${card.id}`)!.note).toBeUndefined()
    })

    it('by default the current month is today\'s', () => {
      const { t, card } = carried()
      setToday('2026-02-10')
      try {
        expect(find(statementFor(t, '2026-02').s, `acc:${card.id}`)!.note).toBe('not checked against the statement')
        expect(find(statementFor(t, '2026-03').s, `acc:${card.id}`)!.note).toBeUndefined()
      } finally {
        restoreToday()
      }
    })
  })
})
