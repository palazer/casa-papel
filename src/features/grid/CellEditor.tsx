import { useMemo, useRef, useState } from 'react'
import { Repeat, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Segmented } from '@/components/Segmented'
import { cn } from '@/lib/utils'
import { currencyChoices } from '@/app/currencies'
import { AmountHint } from '@/components/AmountHint'
import { amountToInput, formatAmount, formatMonth, ordinalDay, parseAmount, unreadableAmount } from '@/app/format'
import { readPref, writePref } from '@/app/prefs'
import { useStore } from '@/app/store'
import { cellKey, conversionCurrency, householdFx, rateInfo, typedAmount, type EngineOutput } from '@/engine'
import { Check } from '@/components/Check'
import { RepeatField } from '@/features/recurring/RepeatField'
import {
  addMonths, cadenceOf, canCarryRule, certaintyOf, compareMonths, dateOn, dayOfDate, fromMinor, isArrivingRow, isDue, isTakenFromAccount, isoDateOfToday, lastDayOfMonth, newId, nextDue, parseMonth, payContext, payerContext, payerOf, rowPayer, isPaymentRow, isPayOffRow, repeatOf, runningSchedules, sameRepeat, scheduleCertainty, takesDay, toMinor, usualMethod, withStatus,
  type CellItem, type Conversion, type Household, type ItemStatus, type MonthKey, type RepeatChoice, type Repeating, type Row, type Tables,
} from '@/model'
import {
  canStandAlone, cellPut, clearCell, currencyHeldReason, derivedRowReason, endRecurringFrom, itemsFromCurrent, oneMonthValuesReplaced, planFollowing, refreshRates, rowInNewCurrency, saveRowMonth, setCellItems, setCellValue, skipRecurringMonth,
  thirdCurrencyReason, type EditScope, type Mutation, type RuleTarget,
} from '@/store'
import { DaySelect, MethodSelect, PaidBySelect, UsualPaidFields, payingAdults } from '@/features/payments/PaidFields'
import { RemoveDialog } from '@/features/remove/RemoveDialog'
import { RuleFields, RulePicker } from '@/features/rules/RuleDialog'
import { ruleFacts, type RuleKind } from '@/features/rules/ruleFacts'
import { DoneDot } from '@/components/DoneDot'
import { NativeSelect } from '@/components/NativeSelect'
import { ConversionPanel } from './ConversionPanel'
import { RateLine } from './RateLine'
import { aloneText, followingEffects, followingText, onlyThisMonthText } from './followingText'
import { fundingOptions as buildFundingOptions } from './funding'
import { HELP } from '@/app/help'
import { InfoTip, TipLabel } from '@/components/InfoTip'
import { saveError } from '@/app/saveError'
import { txt } from '@/i18n'

const T = txt.grid.cell

interface Props {
  tables: Tables
  engine: EngineOutput
  household: Household
  row: Row
  month: MonthKey
  /** For a row that can carry a rule: the choice the dialog opens on, instead of how this month's amount is set now. */
  startRule?: RuleKind
  onClose: () => void
  /** The row was saved into another category (null: into none): the screen can show where it went. */
  onMoved?: (categoryId: string | null) => void
}

type Mode = 'value' | 'items'
type StatusChoice = 'default' | ItemStatus
const STATUS_LABEL: Record<ItemStatus, string> = { projected: txt.common.estimate, committed: T.certain, done: txt.common.done }

/** A new unnamed item: what a single amount is stored as once it has a certainty, a source or a conversion of its own. */
const blankItem = (): Omit<CellItem, 'amount' | 'status' | 'fundedBy'> => ({ id: newId(), label: '', date: null, note: null, recurringItemId: null, kind: 'normal', skipped: false })
/** An item as it is stored, without what the calculation added to it for the screen. */
function storedItem(item: CellItem & { effectiveAmount?: number }): CellItem {
  const { effectiveAmount: _worked, ...stored } = item
  return stored
}

/**
 * The one dialog of a row in a month (DESIGN.md §8): its amount, as a single amount or as items, how sure it is and
 * how it repeats. A single amount is for this and the following months, for this month only, or goes on a schedule; every item says
 * for itself how it repeats, and the row's schedules that land in other months are listed too, so they can be
 * changed from any month. A row that can carry a rule (pocket money, the transfer that fills an account) starts with
 * "How the amount is set": a fixed amount shows these fields, a percentage or the rest shows the rule's. Two things
 * of the row itself are chosen here too, for every month of it, and saved with the amount: the currency it is typed
 * in, beside the amount, and the category it sorts under, on the line of the two tabs.
 */
export function CellEditor({ tables, engine, household, row, month, startRule, onClose, onMoved }: Props) {
  const store = useStore()
  const cell = engine.cells[cellKey(row.id, month)]
  // ----- the rule, for a row that can carry one -----
  const ruleTarget = useMemo<RuleTarget>(() => ({ rowId: row.id }), [row.id])
  const facts = useMemo(() => (canCarryRule(row) ? ruleFacts(tables, household, ruleTarget) : null), [tables, household, row, ruleTarget])
  /** The app works this month's amount out: the dialog opens on the rule that does, and has no amount to type. */
  const worked = cell?.source === 'derived'
  const [ruleKind, setRuleKind] = useState<RuleKind>(startRule ?? (worked && facts ? facts.current : 'fixed'))
  const showRuleFields = !!facts && !facts.error && (ruleKind !== 'fixed' || worked)
  /** A rule fills this row's other months, so an amount typed here is for this month alone. */
  const ruleRuns = !!facts && (facts.current !== 'fixed' || facts.wasShareOfTotal)
  const base = household.baseCurrency
  const rowCurrency = row.currency ?? base
  // the engine's currency: a follower takes its target's
  const stored = cell?.currency ?? rowCurrency
  /** The currency chosen here, until it is saved with the amount. */
  const [picked, setPicked] = useState<string | null>(null)
  const currency = picked ?? stored
  /** A row that types its own amounts says here which currency they are in; a month that carries another one is left alone. */
  const canPickCurrency = stored === rowCurrency && !row.followsRowId && !derivedRowReason(row, household.closingRule)
  /** What the save hands on: the row's new currency (null for the household's own), or nothing when it did not change. */
  const newCurrency = picked != null && picked !== rowCurrency ? (picked === base ? null : picked) : undefined
  // ----- the row's category: one of its section's, for a row the Statement lists under categories (a payment that
  // counts as spending is one of them: it stands with the expenses) -----
  const categories = useMemo(
    () => tables.categories.filter((c) => !c.deletedAt && c.section === row.section).sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0)),
    [tables.categories, row.section],
  )
  const rowCategory = row.categoryId && categories.some((c) => c.id === row.categoryId) ? row.categoryId : ''
  /** The category chosen here ('' for none), until it is saved with the amount. */
  const [category, setCategory] = useState(rowCategory)
  const canPickCategory = categories.length > 0 && row.section !== 'transfer' && (row.kind === 'plain' || row.kind === 'salary' || isPayOffRow(row))
  const newCategory = category !== rowCategory ? category || null : undefined
  // ----- "Usually paid": the row's day and method of payment, while the household plans its payments -----
  const payments = !!household.payments && takesDay(row)
  /** An income row says the day its amounts arrive on, and no method. */
  const arrives = isArrivingRow(row)
  const payCtx = useMemo(() => payContext(tables), [tables])
  const usualNow = usualMethod(row, payCtx)?.id ?? null
  const [payDay, setPayDay] = useState<number | null>(row.payDay ?? null)
  const [payMethodId, setPayMethodId] = useState<string | null>(usualNow)
  const newPay = payments && (payDay !== (row.payDay ?? null) || payMethodId !== usualNow) ? { payDay, payMethodId } : undefined
  // ----- "Paid by": who pays the row's amounts, from two adults on; it needs no day-and-method planning -----
  const adults = useMemo(() => payingAdults(tables, row.paidBy), [tables, row.paidBy])
  const canSayPayer = isPaymentRow(row) && (adults.length > 1 || row.paidBy != null)
  const payerCtx = useMemo(() => payerContext(tables), [tables])
  const [paidBy, setPaidBy] = useState<string | null>(row.paidBy ?? null)
  const newPaidBy = canSayPayer && paidBy !== (row.paidBy ?? null) ? paidBy : undefined
  /** The row as the dialog holds it, for what an amount follows when it says nothing itself. */
  const rowPays = { payDay, payMethodId, paidBy }
  /** The account an expense paid with this method comes out of, where the method says so (rule W2). */
  const locale = household.locale
  /** Rows driven by a schedule: no carry-forward, no single amount; the posted items are the content. */
  const isRecurringRow = engine.recurringRowIds.includes(row.id)
  /** Expense rows taken out of this income, with this month's amount in the base currency. */
  const deductions = row.section === 'income'
    ? tables.rows.filter((r) => !r.deletedAt && (!r.archivedMonth || compareMonths(r.archivedMonth, month) > 0) && r.deductedFromRowId === row.id).map((r) => ({ id: r.id, name: r.name, valueBase: engine.cells[cellKey(r.id, month)]?.valueBase ?? 0 }))
    : []

  // "How sure" on a single amount is stored as one unlabelled item; keep showing it as a single amount
  const soloItem = cell?.source === 'items' && cell.items.length === 1 && cell.items[0].kind === 'normal' && !cell.items[0].label && !cell.items[0].recurringItemId && !cell.items[0].skipped ? cell.items[0] : null
  const [mode, setMode] = useState<Mode>(isRecurringRow || (cell?.source === 'items' && !soloItem) ? 'items' : 'value')
  // A payment to a loan or a card that owed less than the payment counts for less (`asked` is then what was planned).
  // The form edits what is planned: that is what is stored, and what counts again once more is owed.
  const [text, setText] = useState(() => amountToInput(cell ? cell.asked ?? cell.value : 0, stored, locale))
  const paidOffLoan = cell?.asked != null ? tables.accounts.find((a) => a.id === row.accountId)?.name ?? T.theLoanOrCard : null
  // The choice starts from what the month holds, so that saving without touching it keeps what the month is: an
  // amount that is this month's alone opens on "Only this month", an amount of its own that runs on opens on the
  // other choice. A month that only carries (or is empty) has neither: money taken out of an account is a one-off
  // unless you say otherwise, and any other row opens on the choice you made last.
  const oneOff = isTakenFromAccount(row)
  /** This month's amount is, or would be, the row's only one: the dialog then asks whether the other months show the row. */
  const canBeAlone = useMemo(() => canStandAlone(tables, row.id, month), [tables, row.id, month])
  /** The row was put away from every other month before: the box opens unticked. */
  const isAlone = canBeAlone && row.archivedMonth != null
  const ownAmount = cell?.cell != null && cell.cell.mode !== 'inherit' && (cell.source === 'value' || cell.source === 'items')
  const [scope, setScope] = useState<EditScope>(() => (ownAmount ? (cell.cell?.once ? 'this-month' : 'from-now-on') : oneOff || isAlone ? 'this-month' : readPref<EditScope>('editScope', 'from-now-on')))
  /** The choice as you make it; it is remembered for the next month that has none of its own. */
  const pickScope = (next: EditScope) => {
    setScope(next)
    if (!oneOff) writePref('editScope', next)
  }
  const [status, setStatus] = useState<StatusChoice>(soloItem ? soloItem.status : 'default')
  const [fundedBy, setFundedBy] = useState<CellItem['fundedBy']>(soloItem ? soloItem.fundedBy : row.defaultFundedBy)
  /** The conversion recorded for the single amount (rule X10), as the panel has it until Save. */
  const [conversion, setConversion] = useState<Conversion | null>(soloItem?.conversion ?? null)
  const [items, setItems] = useState<CellItem[]>(() => itemsFromCurrent(cell, row.defaultFundedBy, row.defaultStatus))
  /** An item's amount field is read once; an amount that follows from its conversion is written in by drawing it anew. */
  const [amountDrawn, setAmountDrawn] = useState<Record<string, number>>({})
  /** For edited scheduled items: does the change apply only here or from this month on? */
  const [applyTo, setApplyTo] = useState<Record<string, EditScope>>({})
  const [removing, setRemoving] = useState<string | null>(null)
  /** "All occurrences" hands the schedule to the remove dialog, which says what goes with it. */
  const [removingSchedule, setRemovingSchedule] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** A single amount put on a schedule; "This and following months" and "Only this month" are `scope`. */
  const [onSchedule, setOnSchedule] = useState(false)
  const [rhythm, setRhythm] = useState<Repeating>(() => ({ kind: 'every', interval: 12, anchor: parseMonth(month).month }))
  /** How an item repeats, where that was touched here; the others keep what they have. */
  const [repeats, setRepeats] = useState<Record<string, RepeatChoice>>({})
  /** The row's schedules that land in other months, where one was changed here: its amount as typed, its rhythm, its name. */
  const [others, setOthers] = useState<Record<string, { text?: string; repeat?: Repeating; name?: string }>>({})
  /** What was typed into an item's amount: the item keeps only the number, and a sum is shown worked out under its field. */
  const [typedAmounts, setTypedAmounts] = useState<Record<string, string>>({})
  /** The schedule from another month that is being asked how to stop. */
  const [stopping, setStopping] = useState<string | null>(null)
  /** What a removal did, said in the dialog: it is done at once, and the rest of what was typed is still here. */
  const [notice, setNotice] = useState<string | null>(null)

  const original = useMemo(() => new Map((cell?.items ?? []).map((i) => [i.id, i])), [cell])
  const schedules = useMemo(() => new Map(tables.recurringItems.map((r) => [r.id, r])), [tables.recurringItems])
  /** A schedule can be started here on a row that takes one: not on one a rule can work out, nor on an estimate. */
  const canSchedule = !canCarryRule(row) && row.kind !== 'to-savings' && row.kind !== 'category-estimate' && row.pocketMode == null
  /** How an item repeats as stored: its schedule's rhythm while that runs on after this month. */
  const storedRepeat = (it: CellItem): RepeatChoice => {
    const s = it.recurringItemId ? schedules.get(it.recurringItemId) : undefined
    return s && !s.deletedAt && !(s.endMonth && compareMonths(s.endMonth, month) <= 0) ? repeatOf(s) : { kind: 'none' }
  }
  const repeatFor = (it: CellItem): RepeatChoice => repeats[it.id] ?? storedRepeat(it)
  const repeating = (it: CellItem) => it.kind === 'normal' && !it.skipped && repeatFor(it).kind !== 'none'
  /** The row's schedules with nothing in this month's list: they land in other months, and are changed from here too. */
  const elsewhere = runningSchedules(tables.recurringItems, row.id, month).filter((s) => !items.some((i) => i.recurringItemId === s.id) && nextDue(s, month) !== null)
  /** The amount typed for one of them: undefined while untouched, not a number when it cannot be read. */
  const otherAmount = (id: string): number | undefined => {
    const typed = others[id]?.text
    if (typed == null) return undefined
    return typed.trim() === '' ? 0 : parseAmount(typed, currency, locale) ?? Number.NaN
  }
  /** Once saved, something in the row lands by itself: later months then show only that. */
  const willRepeat = elsewhere.length > 0 || items.some(repeating)
  /** Items that are this month's alone: they are what a row on a schedule does not bring back. */
  const plain = items.filter((it) => it.kind === 'normal' && !it.skipped && !repeating(it))
  const nextMonth = addMonths(month, 1)
  const landsNext = [
    ...items.filter(repeating).filter((it) => isDue({ ...cadenceOf(repeatFor(it) as Repeating), startMonth: month, endMonth: null }, nextMonth)).map((it) => ({ name: it.label.trim() || row.name, amount: it.amount })),
    ...elsewhere.filter((s) => isDue({ ...cadenceOf(others[s.id]?.repeat ?? repeatOf(s)), startMonth: s.startMonth, endMonth: s.endMonth }, nextMonth)).map((s) => ({ name: s.name, amount: otherAmount(s.id) ?? s.amount })),
  ]
  const fundingOptions = useMemo(() => buildFundingOptions(tables, [row.defaultFundedBy, ...items.map((i) => i.fundedBy)]), [tables, row.defaultFundedBy, items])
  /**
   * Rule X15 on the spot: the sentence when the currency or a source picked here would make the amount count across
   * three currencies. Save waits until it is gone; the store refuses the same with the same words.
   */
  const thirdCurrency = useMemo(() => {
    const sources = mode === 'value' ? [fundedBy] : items.filter((i) => !i.skipped).map((i) => i.fundedBy)
    const asked: Mutation[] = sources.length ? [cellPut(tables.cells.find((c) => c.rowId === row.id && c.month === month), {
      rowId: row.id, month, mode: 'items', value: null, items: sources.map((s) => ({ ...blankItem(), amount: 0, status: row.defaultStatus, fundedBy: s })),
    }, 0)] : []
    if (newCurrency !== undefined) asked.push({ op: 'put', table: 'rows', record: { ...row, currency: newCurrency } })
    // a month that holds a recorded conversion keeps the row in its currency
    return (newCurrency !== undefined ? currencyHeldReason(tables, row.id, newCurrency) : null) ?? thirdCurrencyReason(tables, asked)
  }, [tables, row, month, mode, fundedBy, items, newCurrency])
  // ----- a recorded conversion (rule X10): where money is really changed into another currency on its way -----
  const rowAsSaved = newCurrency !== undefined ? { ...row, currency: newCurrency } : row
  const conversionIn = (source: CellItem['fundedBy']) => conversionCurrency(tables, rowAsSaved, source, currency)
  const fx = useMemo(() => householdFx(tables.fxRates, household), [tables.fxRates, household])
  const monthRateOf = (foreign: string) => rateInfo(fx, base, foreign, month)?.rate ?? null
  /** The day whose official rate the panel offers first: the month's last, or today in a month that is not over. */
  const today = isoDateOfToday()
  const rateDay = lastDayOfMonth(month) < today ? lastDayOfMonth(month) : today
  /** The other currency of the single amount's conversion; a recorded one stays offered, to be removed, whatever changed. */
  const singleForeign = conversionIn(fundedBy) ?? conversion?.foreign ?? null

  // the rule fills the months after this one: nothing carries on from a typed amount, and nothing is held for it
  const saveScope: EditScope = ruleRuns ? 'from-now-on' : scope

  // A currency picked here that counts other decimals (krónur have no cents): what is said before saving reads the
  // row's amounts in the new unit, as the save will (`rowInNewCurrency`). Otherwise this is the screen's own figures.
  const moved = useMemo(
    () => rowInNewCurrency(tables, engine, row.id, newCurrency === undefined ? undefined : { currency: newCurrency }, 0),
    [tables, engine, row.id, newCurrency],
  )

  const itemsTotal = items.filter((i) => !i.skipped).reduce((s, i) => s + (i.kind === 'carry' ? prevValue() : Number.isFinite(i.amount) ? i.amount : 0), 0)

  // ----- what the choice under the amount does to the months after this one, said before saving -----
  /** The amount as the form holds it now; null while it cannot be read. */
  const amountNow = mode === 'value' ? (text.trim() === '' ? 0 : parseAmount(text, currency, locale)) : itemsTotal
  // the same function the save runs, so the sentence and the save cannot disagree
  const following = amountNow == null || !Number.isFinite(amountNow) ? { replaced: [], kept: [] } : planFollowing(moved.tables, moved.engine, row.id, month, amountNow, 0)
  const after = moved.engine.cells[cellKey(row.id, nextMonth)]
  /** What the month after goes on with when this month is this month's alone: its own amount, or what this month handed on until now. */
  const goesOn = after?.source === 'archived' ? undefined : after?.cell && after.cell.mode !== 'inherit' ? typedAmount(after) : moved.engine.cells[cellKey(row.id, month)]?.handsOn ?? null

  // ----- "Show this row in the other months too" -----
  const [inOthers, setInOthers] = useState(!isAlone)
  /** What is saved is this month's alone: only then can the row do without its other months. */
  const savesOnce = !ruleRuns && !isRecurringRow && scope === 'this-month' && (mode === 'value' ? !onSchedule : !willRepeat)
  const alone = canBeAlone && savesOnce && !inOthers
  const onceText = alone ? aloneText(month, locale) : onlyThisMonthText(month, isAlone ? null : goesOn, currency, locale)
  const othersBox = canBeAlone && savesOnce && (
    <Check label={T.showInOtherMonths} checked={inOthers} onChange={(e) => setInOthers(e.target.checked)} />
  )

  /** What changed on the row itself and goes with the save; nothing when nothing did. An amount for other months too brings the row back to them. */
  const rowChange = newCurrency !== undefined || newCategory !== undefined || newPay || newPaidBy !== undefined || alone !== isAlone
    ? { currency: newCurrency, categoryId: newCategory, pay: newPay, paidBy: newPaidBy, ...(alone !== isAlone ? { onlyIn: alone ? month : null } : {}) }
    : undefined

  /** Another currency for the row: the digits on screen stay and are read in it. */
  function pickCurrency(next: string) {
    setItems((list) => list.map((it) => (it.kind === 'normal' && Number.isFinite(it.amount) ? { ...it, amount: toMinor(fromMinor(it.amount, currency), next) } : it)))
    setPicked(next)
    setError(null)
    // a currency the household has no rate for yet: ask now, so the line under the amount can say what it is worth
    if (next !== base && !tables.fxRates.some((r) => r.pair === `${base}/${next}`)) void refreshRates(store, fetch, [next]).catch(() => undefined)
  }

  /** What a carried item is worth: what the month before hands to this one, as the calculation says it. */
  function prevValue(): number {
    return moved.engine.cells[cellKey(row.id, month)]?.given ?? 0
  }

  /** A save of the amount, and of what changed on the row with it; a row that changed category tells the screen. */
  const saving = (fn: () => Promise<void>) => async () => {
    await fn()
    if (newCategory !== undefined) onMoved?.(newCategory)
  }

  // one save at a time: Enter in the amount field is not a button, so `busy` alone does not stop a second press
  const running = useRef(false)
  async function run(fn: () => Promise<void>, close = true) {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError(null)
    try {
      await fn()
      if (close) onClose()
    } catch (e) {
      setError(saveError(e, txt.common.couldNotSave))
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  function saveValue() {
    const minor = text.trim() === '' ? 0 : parseAmount(text, currency, locale)
    if (minor == null) {
      setError(unreadableAmount(text))
      return
    }
    // A single amount that is stored as one item keeps what that item holds beside its amount, above all the
    // conversion that was recorded for it (`CellItem.conversion`): built anew field by field, it would lose it.
    // what the item held beside its amount stays; its conversion is the one the panel has now
    const { conversion: _was, was: _sure, ...kept } = soloItem ? storedItem(soloItem) : blankItem()
    const chosen = status === 'default' ? row.defaultStatus : status
    // a tick keeps how sure the amount was, so that the months after it and taking the tick off keep it too
    const sure = soloItem ? certaintyOf(storedItem(soloItem), row.defaultStatus) : row.defaultStatus
    const single: CellItem = { ...kept, amount: minor, status: chosen, ...(chosen === 'done' ? { was: sure } : {}), fundedBy, ...(conversion && !onSchedule ? { conversion } : {}) }
    if (onSchedule && !ruleRuns) {
      if (minor === 0) return setError(T.typeTheAmountThat)
      if (rhythm.kind === 'months' && rhythm.months.length === 0) return setError(txt.common.pickAMonth)
      // the amount becomes the row's schedule, named after the row; it lands this month only if its rhythm does
      return void run(saving(() => saveRowMonth(store, row.id, month, { items: [single], repeats: { [single.id]: rhythm }, scope: 'from-now-on', row: rowChange })))
    }
    // A plain value takes the row's defaults; any other certainty or source is stored as one unlabelled item, and so
    // is an amount with a recorded conversion: set back from Done it keeps the conversion, which counts again once done.
    if (status === 'default' && fundedBy === row.defaultFundedBy && !conversion) return void run(saving(() => setCellValue(store, row.id, month, minor, saveScope, rowChange)))
    void run(saving(() => setCellItems(store, row.id, month, [single], saveScope, rowChange)))
  }

  /** A scheduled item whose amount, funding, day or method was edited here. */
  const changedScheduled = (it: CellItem) => {
    const o = original.get(it.id)
    // how sure it is counts as a change too; a tick does not
    const sure = o != null && o.status !== 'done' && it.status !== 'done' && o.status !== it.status
    return !!it.recurringItemId && !!o && (o.amount !== it.amount || o.fundedBy !== it.fundedBy || sure || (o.date ?? null) !== (it.date ?? null) || (o.methodId ?? null) !== (it.methodId ?? null))
  }

  const usualFields = (payments || canSayPayer) && (
    <>
      {payments && (
        <UsualPaidFields
          tables={tables} day={payDay} methodId={payMethodId} onDay={setPayDay} onMethod={setPayMethodId} idPrefix="cell-usual" arrives={arrives}
          says={T.usualSays(mode === 'value', !!newPay)}
        />
      )}
      {canSayPayer && (
        <div className="space-y-1.5" data-testid="row-paid-by">
          <TipLabel htmlFor="cell-paid-by" help="row.paidBy">{txt.common.paidBy}</TipLabel>
          <PaidBySelect id="cell-paid-by" className="w-full sm:w-2/3" adults={adults} value={paidBy} onChange={setPaidBy} follows={rowPayer({ ...rowPays, paidBy: null }, payerCtx)} />
          <p className="text-xs text-muted-foreground">{txt.payments.fields.paidByEveryMonth}</p>
        </div>
      )}
    </>
  )

  /** The items, how each repeats and what changed on the schedules of other months, saved as one step. */
  function saveItems() {
    for (const it of items) {
      const named = it.label.trim() ? `"${it.label.trim()}"` : null
      if (it.kind === 'normal' && !Number.isFinite(it.amount)) return setError(unreadableAmount(typedAmounts[it.id] ?? '', T.hasAnAmountThat(named)))
      const choice = repeatFor(it)
      if (choice.kind === 'months' && choice.months.length === 0) return setError(T.pickAtLeastOne2(named))
    }
    const changes: Record<string, { amount?: number; repeat?: Repeating; name?: string }> = {}
    for (const s of elsewhere) {
      const draft = others[s.id]
      if (!draft) continue
      const amount = otherAmount(s.id)
      if (amount != null && !Number.isFinite(amount)) return setError(unreadableAmount(draft.text ?? '', T.hasAnAmountThat2(s.name)))
      if (draft.repeat?.kind === 'months' && draft.repeat.months.length === 0) return setError(T.pickAtLeastOne3(s.name))
      changes[s.id] = { amount, repeat: draft.repeat, name: draft.name }
    }
    void run(saving(() => saveRowMonth(store, row.id, month, { items, repeats, applyTo, others: changes, scope: isRecurringRow ? 'this-month' : saveScope, row: rowChange })))
  }

  function updateItem(id: string, patch: Partial<CellItem>) {
    setItems((list) => list.map((it) => (it.id === id ? { ...it, ...patch } : it)))
  }

  /** An item's status: a tick keeps how sure it was; taking it off gives that back, else its schedule's or the row's. */
  function setItemStatusTo(id: string, next: ItemStatus | 'undone') {
    setItems((list) => list.map((it) => (it.id === id ? withStatus(it, next, scheduleCertainty(it.recurringItemId ? schedules.get(it.recurringItemId) : null, row)) : it)))
  }

  const liveItems = items.filter((i) => !i.skipped)
  const doneCount = liveItems.filter((i) => i.status === 'done').length
  function markAllDone() {
    setItems((list) => list.map((it) => (it.skipped ? it : withStatus(it, 'done', row.defaultStatus))))
  }

  function addItem() {
    setItems((list) => [
      ...list,
      { id: newId(), label: '', amount: 0, status: row.defaultStatus, fundedBy: row.defaultFundedBy, date: null, note: null, recurringItemId: null, kind: 'normal', skipped: false },
    ])
  }

  function removePlain(id: string) {
    setItems((l) => l.filter((x) => x.id !== id))
  }

  /**
   * A schedule that was stopped or removed leaves the list; everything else typed here stays, still unsaved. When it
   * was the row's last one, the row is an ordinary row again and the store has made what its months hold theirs alone
   * (`planDropSchedule`): an item here that carried the month before's amount holds that amount itself now, as its
   * stored twin does. Left as a carried item it would be saved as one, and be worth nothing.
   */
  function dropSchedule(scheduleId: string, said: string) {
    const last = !tables.recurringItems.some((r) => !r.deletedAt && r.rowId === row.id && r.id !== scheduleId)
    setItems((list) => list.filter((x) => x.recurringItemId !== scheduleId).map((x) => (last && x.kind === 'carry' ? { ...x, kind: 'normal' as const, amount: prevValue() } : x)))
    setNotice(T.whatYouTypedHere(said))
  }

  /**
   * Scheduled items are removed through the store so the schedule does not post them straight back. That is done at
   * once and is a step of its own; the dialog stays open, so what else was typed in it is not lost.
   */
  function removeScheduled(it: CellItem, how: 'this-month' | 'from-now-on' | 'all') {
    const scheduleId = it.recurringItemId!
    setRemoving(null)
    if (how === 'this-month') {
      void run(async () => {
        await skipRecurringMonth(store, scheduleId, month, true)
        updateItem(it.id, { skipped: true })
      }, false)
    } else if (how === 'all') {
      setRemovingSchedule(scheduleId)
    } else {
      void run(async () => {
        await endRecurringFrom(store, scheduleId, month)
        dropSchedule(scheduleId, T.isRemovedFromOn(it.label, formatMonth(month, locale, 'long')))
      }, false)
    }
  }

  /** A schedule that lands in other months, stopped from this one on. */
  function stopElsewhere(scheduleId: string, name: string) {
    setStopping(null)
    void run(async () => {
      await endRecurringFrom(store, scheduleId, month)
      dropSchedule(scheduleId, T.isStoppedFromOn(name, formatMonth(month, locale, 'long')))
    }, false)
  }

  function restoreScheduled(it: CellItem) {
    void run(async () => {
      await skipRecurringMonth(store, it.recurringItemId!, month, false)
      updateItem(it.id, { skipped: false })
    }, false)
  }

  const title = `${row.name} · ${formatMonth(month, locale, 'long')}`
  const sourceText =
    cell?.source === 'derived' ? T.workedOutByThe :
    cell?.source === 'inherit' ? T.carriedFromThePrevious :
    cell?.source === 'value' ? T.setInThisMonth :
    cell?.source === 'items' ? (soloItem ? T.setInThisMonth : isRecurringRow ? T.onASchedule : T.itemCount(cell.items.length)) :
    cell?.source === 'empty' ? (isRecurringRow ? T.nothingLandsThisMonth : T.nothingYet) : ''

  // the codes alone: the field is narrow, and the household's own comes first
  const currencySelect = (
    <NativeSelect aria-label={T.currencyOf(row.name)} title={T.theCurrencyThisRow} className="w-24 shrink-0" value={currency} onChange={(e) => pickCurrency(e.target.value)}>
      {currencyChoices(base, rowCurrency).map((c) => <option key={c} value={c}>{c}</option>)}
    </NativeSelect>
  )
  const currencyNote = newCurrency !== undefined && (
    <p className="text-xs text-muted-foreground" data-testid="currency-note">
      {T.everyMonthOfThis(currency)}
    </p>
  )

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-2xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {T.sourceLine(sourceText, cell ? formatAmount(cell.value, stored, locale) : null)}
          </DialogDescription>
        </DialogHeader>
        {cell?.asked != null && paidOffLoan && (
          <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground" data-testid="paid-off-note">
            {T.isPlannedWasStill(cell.value, formatAmount(cell.asked, stored, locale), formatAmount(cell.value, stored, locale), paidOffLoan)}
          </p>
        )}

        {showRuleFields && facts ? (
          <>
            <RulePicker facts={facts} kind={ruleKind} onKind={setRuleKind} />
            <RuleFields tables={tables} household={household} target={ruleTarget} facts={facts} month={month} kind={ruleKind} onClose={onClose} />
          </>
        ) : (
          <div className="space-y-4">
            {facts && !facts.error && <RulePicker facts={facts} kind={ruleKind} onKind={setRuleKind} />}
            {(!isRecurringRow || canPickCategory) && (
              <div className="space-y-1.5">
                {/* how the amount is typed on the left; where the row sorts on the right, on the same line where there is room */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {!isRecurringRow ? (
                    <div className="inline-flex rounded-md border p-0.5 text-sm" role="tablist">
                      <button role="tab" aria-selected={mode === 'value'} className={cn('rounded px-3 py-1', mode === 'value' && 'bg-muted font-medium')} onClick={() => setMode('value')}>{T.singleAmount}</button>
                      <button role="tab" aria-selected={mode === 'items'} className={cn('rounded px-3 py-1', mode === 'items' && 'bg-muted font-medium')} onClick={() => setMode('items')}>{T.itemized}</button>
                    </div>
                  ) : <span />}
                  {canPickCategory && (
                    <span className="flex items-center gap-2 text-sm">
                      <span className="text-muted-foreground">{txt.common.category}</span>
                      <NativeSelect aria-label={T.categoryOf(row.name)} className="w-40" value={category} onChange={(e) => setCategory(e.target.value)}>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        <option value="">{txt.common.noCategory}</option>
                      </NativeSelect>
                    </span>
                  )}
                </div>
                {newCategory !== undefined && (
                  <p className="text-right text-xs text-muted-foreground" data-testid="category-note">
                    {T.onceSavedThisRow(category, categories.find((c) => c.id === category)?.name)}
                  </p>
                )}
              </div>
            )}

            {mode === 'value' ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cell-amount">{T.amountIn(currency)}</Label>
                  <div className="flex gap-2">
                    <Input id="cell-amount" className="min-w-0 flex-1" autoFocus inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveValue() }} placeholder="0" />
                    {canPickCurrency && currencySelect}
                  </div>
                  <AmountHint text={text} currency={currency} locale={locale} />
                  {currencyNote}
                  {currency !== household.baseCurrency && (
                    <RateLine
                      tables={tables} household={household} month={month} currency={currency} amount={parseAmount(text, currency, locale) ?? 0}
                      recorded={!onSchedule && conversion != null && (status === 'default' ? row.defaultStatus : status) === 'done'}
                    />
                  )}
                  {!onSchedule && singleForeign && (
                    <ConversionPanel
                      amount={parseAmount(text, currency, locale)} currency={currency} home={base} foreign={singleForeign} value={conversion}
                      monthRate={monthRateOf(singleForeign)} day={rateDay} locale={locale} done={(status === 'default' ? row.defaultStatus : status) === 'done'}
                      // recording sets the amount to Done: a conversion says what happened
                      onChange={(c) => { setConversion(c); if (c) setStatus('done') }}
                      onAmount={(m) => setText(amountToInput(m, currency, locale))}
                    />
                  )}
                </div>
                {ruleRuns ? (
                  <p className="text-xs text-muted-foreground" data-testid="rule-runs">{T.thisAmountIsFor(formatMonth(month, locale, 'long'))}</p>
                ) : (
                  <fieldset className="space-y-1.5">
                    <legend className="text-sm font-medium"><span className="inline-flex items-center gap-1">{txt.common.repeats} <InfoTip help="cell.repeats" /></span></legend>
                    <Segmented
                      label={txt.common.repeats} value={onSchedule ? 'schedule' : scope}
                      onChange={(v) => {
                        setOnSchedule(v === 'schedule')
                        if (v !== 'schedule') pickScope(v as EditScope)
                      }}
                      options={[{ value: 'from-now-on', label: txt.common.thisAndFollowing }, ...(canSchedule ? [{ value: 'schedule', label: T.onASchedule }] : []), { value: 'this-month', label: txt.common.onlyThisMonth }]}
                    />
                    {onSchedule ? (
                      <>
                        <RepeatField value={rhythm} onChange={(c) => { if (c.kind !== 'none') setRhythm(c) }} month={month} locale={locale} name={row.name} label={T.howOften} monthly={false} />
                        <p className="text-xs text-muted-foreground">{T.onAScheduleThe}</p>
                      </>
                    ) : (
                      <p className="text-xs text-muted-foreground" data-testid="scope-says">
                        {scope === 'from-now-on' ? followingText(month, following, locale, T.theAmountStaysIn) : onceText}
                      </p>
                    )}
                    {othersBox}
                  </fieldset>
                )}
                <fieldset className="space-y-1.5">
                  <legend className="text-sm font-medium"><span className="inline-flex items-center gap-1">{T.howSure} <InfoTip help="cell.howSure" /></span></legend>
                  <Segmented
                    value={status}
                    onChange={(v) => setStatus(v as StatusChoice)}
                    options={[
                      { value: 'default', label: T.rowDefault(STATUS_LABEL[row.defaultStatus]) },
                      { value: 'projected', label: txt.common.estimate },
                      { value: 'committed', label: T.certain },
                      { value: 'done', label: txt.common.done },
                    ]}
                  />
                </fieldset>
                {row.section === 'expense' && (
                  <div className="space-y-1.5">
                    <TipLabel htmlFor="cell-source" help="cell.comesOutOf">{txt.common.comesOutOf}</TipLabel>
                    <NativeSelect id="cell-source" className="w-full" value={fundedBy} onChange={(e) => setFundedBy(e.target.value as CellItem['fundedBy'])}>
                      {fundingOptions.map((o) => <option key={o.value} value={o.value}>{T.sourceChoice(o.label, o.value, row.defaultFundedBy)}</option>)}
                    </NativeSelect>
                  </div>
                )}
                {usualFields}
              </div>
            ) : (
              <div className="space-y-2">
                {canPickCurrency && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-sm"><span className="font-medium">{T.amountsIn}</span>{currencySelect}</div>
                    {currencyNote}
                  </div>
                )}
                {items.length === 0 && elsewhere.length === 0 && <p className="text-sm text-muted-foreground">{T.noItemsYet}</p>}
                {items.map((it) => {
                  if (it.kind === 'carry') {
                    return (
                      <div key={it.id} className="flex items-center gap-2 rounded-md border border-dashed px-2 py-1.5 text-sm">
                        <span className="flex-1 text-muted-foreground">{T.carriedFromPreviousMonth}</span>
                        <span className="tabular-nums">{formatAmount(prevValue(), currency, locale)}</span>
                        <Button size="icon" variant="ghost" aria-label={T.removeCarriedAmount} onClick={() => removePlain(it.id)}><Trash2 /></Button>
                      </div>
                    )
                  }
                  const schedule = it.recurringItemId ? schedules.get(it.recurringItemId) : undefined
                  if (it.skipped && schedule) {
                    return (
                      <div key={it.id} className="flex items-center gap-2 rounded-md border border-dashed px-2 py-1.5 text-sm text-muted-foreground">
                        <Repeat className="size-3.5" aria-hidden />
                        <span className="flex-1"><s>{it.label}</s> · {T.skippedThisMonth}</span>
                        <Button size="xs" variant="outline" onClick={() => restoreScheduled(it)} disabled={busy}>{txt.common.restore}</Button>
                      </div>
                    )
                  }
                  const edited = changedScheduled(it)
                  const choice = repeatFor(it)
                  /** The rhythm was changed here: that counts from this month on, so the amount is not asked about separately. */
                  const moved = !!schedule && !sameRepeat(choice, storedRepeat(it))
                  /** A change of the schedule from this month on replaces what later months hold of it for themselves: said before saving. */
                  const fromHere = !!schedule && (moved ? choice.kind !== 'none' : edited && applyTo[it.id] === 'from-now-on')
                  const replaces = schedule && fromHere && Number.isFinite(it.amount) ? followingEffects({ replaced: oneMonthValuesReplaced(tables, schedule, month, { amount: it.amount, fundedBy: it.fundedBy }), kept: [] }, locale) : ''
                  /** The other currency of a conversion of this item; none for one a schedule lands, which the schedule keeps writing. */
                  const itemForeign = !schedule ? conversionIn(it.fundedBy) ?? it.conversion?.foreign ?? null : null
                  // "Paid on" and "Paid with": the item's own, or the first choice, which says what it follows
                  const itemName = it.label.trim() || schedule?.name || T.thisItem
                  const followsDay = schedule?.payDay != null ? T.asScheduledDay(ordinalDay(schedule.payDay)) : payDay != null ? T.usual(ordinalDay(payDay)) : txt.common.noDay
                  const scheduleMethod = schedule?.methodId ? payCtx.methods.get(schedule.methodId) : undefined
                  const followsMethod = scheduleMethod ? T.asScheduledMethod(scheduleMethod.name) : payMethodId ? T.usual2(payCtx.methods.get(payMethodId)?.name) : txt.common.noMethod
                  return (
                    <div key={it.id} className={cn('space-y-2 rounded-md border p-2', schedule && 'border-transfer/40')}>
                      {/* the name takes what the other fields leave: they are as narrow as their content allows */}
                      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_6.5rem_7rem_8.5rem_2rem]">
                        {/* a name can always be typed over; for something that repeats it is the schedule's name, in every month */}
                        <div className="flex min-w-0 items-center gap-1.5">
                          {schedule && <Repeat className="size-3.5 shrink-0 text-transfer" aria-hidden />}
                          <Input aria-label={T.itemLabel} placeholder={schedule?.name ?? T.what} value={it.label} onChange={(e) => updateItem(it.id, { label: e.target.value })} />
                        </div>
                        <div className="space-y-0.5">
                          <Input
                            key={amountDrawn[it.id] ?? 0}
                            aria-label={T.itemAmount} inputMode="decimal" placeholder="0"
                            defaultValue={Number.isFinite(it.amount) ? amountToInput(it.amount, currency, locale) : typedAmounts[it.id] ?? ''}
                            // an empty field is zero; anything else that cannot be read is kept as such, so saving says so instead of storing zero
                            onChange={(e) => {
                              const typed = e.target.value
                              setError(null)
                              setTypedAmounts((t) => ({ ...t, [it.id]: typed }))
                              updateItem(it.id, { amount: typed.trim() === '' ? 0 : parseAmount(typed, currency, locale) ?? Number.NaN })
                            }}
                          />
                          <AmountHint text={typedAmounts[it.id] ?? ''} currency={currency} locale={locale} />
                        </div>
                        <NativeSelect aria-label={T.itemStatus} value={it.status} onChange={(e) => setItemStatusTo(it.id, e.target.value as ItemStatus)}>
                          {(['projected', 'committed', 'done'] as ItemStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                        </NativeSelect>
                        <NativeSelect aria-label={txt.common.comesOutOf} value={it.fundedBy} onChange={(e) => updateItem(it.id, { fundedBy: e.target.value as CellItem['fundedBy'] })} disabled={row.section !== 'expense'}>
                          {fundingOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </NativeSelect>
                        <Button size="icon" variant="ghost" aria-label={T.removeItem} onClick={() => (schedule ? setRemoving(removing === it.id ? null : it.id) : removePlain(it.id))}><Trash2 /></Button>
                      </div>
                      {itemForeign && (
                        <ConversionPanel
                          amount={Number.isFinite(it.amount) ? it.amount : null} currency={currency} home={base} foreign={itemForeign} value={it.conversion ?? null}
                          monthRate={monthRateOf(itemForeign)} day={rateDay} locale={locale} done={it.status === 'done'} of={T.ofItem(it.label.trim())}
                          onChange={(c) => {
                            if (c) setItemStatusTo(it.id, 'done')
                            updateItem(it.id, c ? { conversion: c } : { conversion: undefined })
                          }}
                          onAmount={(m) => {
                            updateItem(it.id, { amount: m })
                            setTypedAmounts((t) => ({ ...t, [it.id]: amountToInput(m, currency, locale) }))
                            setAmountDrawn((d) => ({ ...d, [it.id]: (d[it.id] ?? 0) + 1 }))
                          }}
                        />
                      )}
                      {schedule && it.label.trim() !== '' && it.label.trim() !== schedule.name && (
                        <p className="text-xs text-muted-foreground" data-testid="rename-note">{T.renamedFromInEvery(schedule.name)}</p>
                      )}
                      {payments && (
                        <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="item-paid">
                          <span className="text-muted-foreground">{arrives ? txt.common.arrivesOn : txt.common.paidOn}</span>
                          <DaySelect className="h-7 w-36 text-xs" label={arrives ? T.arrivesOn2(itemName) : T.paidOn2(itemName)} none={followsDay} value={dayOfDate(it.date, month)} onChange={(d) => updateItem(it.id, { date: d == null ? null : dateOn(month, d) })} />
                          {!arrives && <span className="text-muted-foreground">{T.with}</span>}
                          {!arrives && <MethodSelect className="h-7 w-52 text-xs" label={T.paidWith(itemName)} none={followsMethod} tables={tables} value={it.methodId ?? null} onChange={(m) => updateItem(it.id, { methodId: m })} />}
                        </div>
                      )}
                      {canSayPayer && (
                        <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="item-paid-by">
                          <span className="text-muted-foreground">{txt.common.paidBy}</span>
                          <PaidBySelect className="h-7 w-52 text-xs" label={txt.payments.fields.paidByOf(itemName)} adults={adults} value={it.paidBy ?? null} onChange={(p) => updateItem(it.id, { paidBy: p })} follows={payerOf({ ...it, paidBy: null }, rowPays, payerCtx)} />
                        </div>
                      )}
                      {(schedule || canSchedule) && (
                        <RepeatField value={choice} onChange={(c) => setRepeats((r) => ({ ...r, [it.id]: c }))} month={month} locale={locale} name={it.label.trim() || schedule?.name || row.name} none={txt.common.onlyThisMonth} />
                      )}
                      {moved && (
                        <p className="text-xs text-muted-foreground">
                          {choice.kind === 'none' ? T.endsAfter(formatMonth(month, locale, 'long')) : T.countsFromEarlierMonths(formatMonth(month, locale, 'long'))}
                        </p>
                      )}
                      {schedule && edited && !moved && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-muted-foreground">{T.applyTheChangeTo}</span>
                          <Segmented
                            value={applyTo[it.id] ?? 'this-month'}
                            onChange={(v) => setApplyTo((a) => ({ ...a, [it.id]: v as EditScope }))}
                            options={[{ value: 'this-month', label: txt.common.onlyThisMonth }, { value: 'from-now-on', label: txt.common.thisAndFollowing }]}
                          />
                        </div>
                      )}
                      {replaces && <p className="text-xs text-muted-foreground" data-testid="schedule-replaces">{replaces}</p>}
                      {schedule && removing === it.id && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-muted-foreground">{T.remove(it.label)}</span>
                          <Button size="xs" variant="outline" onClick={() => removeScheduled(it, 'this-month')} disabled={busy}>{txt.common.onlyThisMonth}</Button>
                          <Button size="xs" variant="outline" onClick={() => removeScheduled(it, 'from-now-on')} disabled={busy}>{txt.common.thisAndFollowing}</Button>
                          <Button size="xs" variant="outline" onClick={() => removeScheduled(it, 'all')} disabled={busy}>{T.allOccurrences}</Button>
                          <Button size="xs" variant="ghost" onClick={() => setRemoving(null)}>{txt.common.cancel}</Button>
                        </div>
                      )}
                    </div>
                  )
                })}
                {/* what repeats in this row and does not land this month: seen, changed and stopped from here all the same */}
                {elsewhere.map((s) => {
                  const draft = others[s.id]
                  const touched = (draft?.repeat != null && !sameRepeat(draft.repeat, repeatOf(s))) || (otherAmount(s.id) != null && otherAmount(s.id) !== s.amount)
                  return (
                    <div key={s.id} className="space-y-2 rounded-md border border-dashed p-2" data-testid="elsewhere">
                      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem_2rem] items-start gap-2">
                        <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                          <Repeat className="size-3.5 shrink-0" aria-hidden />
                          <Input aria-label={T.nameOf(s.name)} placeholder={s.name} value={draft?.name ?? s.name} onChange={(e) => setOthers((o) => ({ ...o, [s.id]: { ...o[s.id], name: e.target.value } }))} />
                        </div>
                        <div className="space-y-0.5">
                          <Input
                            aria-label={T.amountOf(s.name)} inputMode="decimal" placeholder="0" defaultValue={amountToInput(s.amount, currency, locale)}
                            onChange={(e) => { setError(null); setOthers((o) => ({ ...o, [s.id]: { ...o[s.id], text: e.target.value } })) }}
                          />
                          <AmountHint text={draft?.text ?? ''} currency={currency} locale={locale} />
                        </div>
                        <Button size="icon" variant="ghost" aria-label={T.stop(s.name)} onClick={() => setStopping(stopping === s.id ? null : s.id)}><Trash2 /></Button>
                      </div>
                      <RepeatField
                        value={draft?.repeat ?? repeatOf(s)} month={month} locale={locale} name={s.name}
                        onChange={(c) => { if (c.kind !== 'none') setOthers((o) => ({ ...o, [s.id]: { ...o[s.id], repeat: c } })) }}
                      />
                      {touched && (
                        <p className="text-xs text-muted-foreground">
                          {[T.countsFromEarlierMonths(formatMonth(month, locale, 'long')), followingEffects({ replaced: oneMonthValuesReplaced(tables, s, month, { amount: Number.isFinite(otherAmount(s.id)) ? otherAmount(s.id) : undefined }), kept: [] }, locale)].filter(Boolean).join(' ')}
                        </p>
                      )}
                      {stopping === s.id && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-muted-foreground">{T.stop2(s.name)}</span>
                          <Button size="xs" variant="outline" onClick={() => stopElsewhere(s.id, s.name)} disabled={busy}>{T.fromOn(formatMonth(month, locale, 'long'))}</Button>
                          <Button size="xs" variant="outline" onClick={() => { setStopping(null); setRemovingSchedule(s.id) }} disabled={busy}>{T.allOccurrences}</Button>
                          <Button size="xs" variant="ghost" onClick={() => setStopping(null)}>{txt.common.cancel}</Button>
                        </div>
                      )}
                    </div>
                  )
                })}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" onClick={addItem}>{T.addItem}</Button>
                    {liveItems.length > 0 && doneCount < liveItems.length && <Button size="sm" variant="outline" onClick={markAllDone}>{T.markAllDone}</Button>}
                    {liveItems.length > 0 && doneCount === liveItems.length && <span className="inline-flex items-center gap-1.5 text-sm text-done"><DoneDot done={1} total={1} state="all" /><span>{T.allDone}</span></span>}
                    {doneCount > 0 && doneCount < liveItems.length && <span className="text-xs text-muted-foreground">{T.ofDone(doneCount, liveItems.length)}</span>}
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-sm tabular-nums">{T.total(formatAmount(itemsTotal, currency, locale))}</span>
                    {currency !== household.baseCurrency && <RateLine tables={tables} household={household} month={month} currency={currency} amount={itemsTotal} />}
                  </div>
                </div>
                {willRepeat ? (plain.length > 0 || !isRecurringRow) && (
                  // said before saving: a row on a schedule does not carry its other items, or its total, into the next month
                  <p className="text-xs" data-testid="repeat-next">
                    {T.fromThisRowShows(formatMonth(nextMonth, locale, 'long'), landsNext.length, landsNext.map((l) => `${l.name} ${formatAmount(l.amount, currency, locale)}`).join(', '))}
                  </p>
                ) : !isRecurringRow && !ruleRuns && (
                  <fieldset className="space-y-1.5">
                    <legend className="text-sm font-medium">{T.theTotal}</legend>
                    <Segmented label={T.theTotal} value={scope} onChange={(v) => pickScope(v as EditScope)} options={[{ value: 'from-now-on', label: txt.common.thisAndFollowing }, { value: 'this-month', label: txt.common.onlyThisMonth }]} />
                    <p className="text-xs text-muted-foreground" data-testid="scope-says">
                      {scope === 'from-now-on'
                        ? [T.nothingHereRepeatsBy(formatAmount(itemsTotal, currency, locale)), followingEffects(following, locale)].filter(Boolean).join(' ')
                        : onceText}
                    </p>
                    {othersBox}
                  </fieldset>
                )}
                {usualFields}
                <p className="text-xs text-muted-foreground">{T.setAnItemTo}</p>
                {row.section === 'expense' && (
                  <p className="text-xs text-muted-foreground">{HELP['cell.comesOutOf'].text}</p>
                )}
              </div>
            )}
            {deductions.length > 0 && cell && (
              <div className="space-y-1 rounded-md border px-2 py-1.5 text-xs" data-testid="deductions">
                <p className="flex items-center gap-1 font-medium">{T.deductedFromThisIncome} <InfoTip help="cell.deductions" /></p>
                <ul className="divide-y divide-border/60">
                  {deductions.map((d) => <li key={d.id} className="flex justify-between gap-2 py-0.5"><span className="truncate">{d.name}</span><span className="tabular-nums">−{formatAmount(d.valueBase, household.baseCurrency, locale)}</span></li>)}
                </ul>
                <p className="flex justify-between border-t pt-1 font-medium"><span>{T.net}</span><span className="tabular-nums">{formatAmount(cell.netBase, household.baseCurrency, locale)}</span></p>
              </div>
            )}
            {notice && <p className="text-xs text-muted-foreground" role="status">{notice}</p>}
            {thirdCurrency && <p className="text-sm text-destructive" role="alert" data-testid="third-currency">{thirdCurrency}</p>}
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          </div>
        )}

        {!showRuleFields && (
          <DialogFooter className="flex-row flex-wrap gap-2 sm:justify-between">
            <div className="flex gap-2">
              {!isRecurringRow && <Button variant="ghost" onClick={() => void run(() => clearCell(store, row.id, month))} disabled={busy || !cell?.cell}>{ruleRuns ? T.clearBackToThe : T.clearInherit}</Button>}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose} disabled={busy}>{txt.common.cancel}</Button>
              <Button onClick={mode === 'value' ? saveValue : saveItems} disabled={busy || thirdCurrency != null}>{txt.common.save}</Button>
            </div>
          </DialogFooter>
        )}
      </DialogContent>
      {removingSchedule && (
        <RemoveDialog
          target={{ kind: 'schedule', id: removingSchedule }} tables={tables} household={household} onClose={() => setRemovingSchedule(null)}
          onDone={() => dropSchedule(removingSchedule, T.isRemoved(schedules.get(removingSchedule)?.name))}
        />
      )}
    </Dialog>
  )
}
