import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Segmented } from '@/components/Segmented'
import { formatMonth } from '@/app/format'
import { useStore } from '@/app/store'
import { sortRows } from '@/engine'
import { ENTITY_KIND_LABEL, holdsBalance, isArrivingRow, monthOfDate, payContext, payerContext, rowPayer, usualMethod, type Account, type FundedBy, type Household, type MonthKey, type Row, type Section, type Tables } from '@/model'
import { accountTypeForRow, derivedRowReason, fitsRow, followRow, setRowAccount, setRowDeductedFrom, setRowFundedBy, setPaidBy, setRowScope, setUsualPayment, thirdCurrencyReason, updateRow } from '@/store'
import { NativeSelect } from '@/components/NativeSelect'
import { PaidBySelect, UsualPaidFields, payingAdults } from '@/features/payments/PaidFields'
import { fundingOptions } from './funding'
import { currencyChoices, currencyLabel } from '@/app/currencies'
import { HELP } from '@/app/help'
import { TipLabel } from '@/components/InfoTip'
import { accountHelp, accountVerb, landingAccounts, movesMoney, namesNoAccount } from './rowAccount'
import { saveError } from '@/app/saveError'
import { lower, txt } from '@/i18n'

const T = txt.grid.rowDialogs

interface Base {
  row: Row
  tables: Tables
  household: Household
  onClose: () => void
}

const SECTIONS: Array<{ key: Section; title: string }> = [
  { key: 'income', title: txt.common.income },
  { key: 'expense', title: txt.common.expenses },
  { key: 'transfer', title: txt.common.transfers },
]

/** Busy and error state for a dialog that saves once and closes. */
export function useSave(onClose: () => void) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Buttons are disabled while a save runs, but Enter in a field is not a button: a second press before the first
  // has finished must not save twice (a top-up would be added twice).
  const running = useRef(false)
  const save = async (fn: () => Promise<void>) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError(null)
    try {
      await fn()
      onClose()
    } catch (e) {
      setError(saveError(e, txt.common.couldNotSave))
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  return { error, busy, save }
}

/**
 * Rule X15 on the spot: why the row with `patch` would make an amount count across three currencies, or null. The
 * dialog shows it under its field as soon as the choice is made and holds Save back; the store refuses the same.
 */
function thirdCurrencyOf(tables: Tables, row: Row, patch: Partial<Row>): string | null {
  return thirdCurrencyReason(tables, [{ op: 'put', table: 'rows', record: { ...row, ...patch } }])
}
const Refusal = ({ text }: { text: string | null }) => (text ? <p className="text-sm text-destructive" role="alert" data-testid="third-currency">{text}</p> : null)

/** Where a spending row's single amounts come out of, from a month on (`month`: the one on screen, else the current one) or for all months. */
export function RowSourceDialog({ row, tables, household, month: shown, onClose }: Base & { month?: MonthKey }) {
  const store = useStore()
  const options = fundingOptions(tables, [row.defaultFundedBy])
  const [fundedBy, setFundedBy] = useState<FundedBy>(row.defaultFundedBy)
  const [scope, setScope] = useState<'from-month' | 'all-months'>('from-month')
  const { error, busy, save } = useSave(onClose)
  const month = shown ?? monthOfDate()
  const oldLabel = options.find((o) => o.value === row.defaultFundedBy)?.label ?? T.theOldSource
  const third = thirdCurrencyOf(tables, row, { defaultFundedBy: fundedBy })

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{txt.common.comesOutOf}</DialogTitle>
          <DialogDescription>{T.row(row.name)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="row-source">{T.singleAmountsInThis}</Label>
            <NativeSelect id="row-source" className="w-full" value={fundedBy} onChange={(e) => setFundedBy(e.target.value as FundedBy)}>
              {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </NativeSelect>
            <p className="text-xs text-muted-foreground">{T.itemsThatHaveTheir(HELP['cell.comesOutOf'].text)}</p>
            <Refusal text={third} />
          </div>
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">{T.appliesTo}</legend>
            <Segmented
              value={scope}
              onChange={(v) => setScope(v as 'from-month' | 'all-months')}
              options={[{ value: 'from-month', label: T.fromOn(formatMonth(month, household.locale)) }, { value: 'all-months', label: T.allMonthsPastIncluded }]}
            />
            <p className="text-xs text-muted-foreground">
              {scope === 'from-month'
                ? T.earlierMonthsStayAs(oldLabel)
                : T.earlierMonthsChangeToo}
            </p>
          </fieldset>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>{txt.common.cancel}</Button>
          <Button onClick={() => void save(() => setRowFundedBy(store, row.id, fundedBy, scope === 'all-months' ? 'all-months' : { from: month }))} disabled={busy || third != null}>{txt.common.save}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Destination for transfers, the card or loan a payment row clears; an ordinary expense can only take off the account it still names. */
export function RowAccountDialog({ row, tables, onClose }: Base) {
  const store = useStore()
  const need = accountTypeForRow(row)
  // an ordinary expense names no account: the one it still names is listed so that it can be taken off
  const named = namesNoAccount(row)
  // pocket money lands only in an account that net worth leaves out; any other account the row still names is not offered
  const pocket = row.kind === 'pocket-money'
  // a row that moves money sends it into the account it names: only one with a balance of its own can receive it
  const moves = movesMoney(row)
  const fits = (a: Account) => (need ? fitsRow(row, a) : moves ? holdsBalance(a) || a.id === row.accountId : !named || a.id === row.accountId)
  // archived accounts are offered only while the row still points at one
  const accounts = pocket ? landingAccounts(tables.accounts) : tables.accounts.filter((a) => !a.deletedAt && fits(a) && (!a.archivedMonth || a.id === row.accountId))
  const [accountId, setAccountId] = useState(() => (pocket && !accounts.some((a) => a.id === row.accountId) ? '' : row.accountId ?? ''))
  const { error, busy, save } = useSave(onClose)
  const verb = accountVerb(row)
  const third = thirdCurrencyOf(tables, row, { accountId: accountId || null })

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{verb}</DialogTitle>
          <DialogDescription>{T.row(row.name)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="row-account">{verb}</Label>
            <NativeSelect id="row-account" className="w-full" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {!need && <option value="">{named ? T.noAccount : pocket ? T.nowhere : moves ? T.noAccountTheMoney : '—'}</option>}
              {need && !accountId && <option value="">{T.pickAnAccount}</option>}
              {accounts.map((a) => <option key={a.id} value={a.id}>{T.accountChoice(a.name, need, a.tracked, moves, holdsBalance(a))}</option>)}
            </NativeSelect>
            <p className="text-xs text-muted-foreground">{accountHelp(row)}</p>
            {need && accounts.length === 0 && <p className="text-xs text-muted-foreground">{T.noAccountOfThe}</p>}
            {pocket && accounts.length === 0 && <p className="text-xs text-muted-foreground" data-testid="no-landing">{T.noAccountIsLeft}</p>}
            <Refusal text={third} />
          </div>
          <p className="text-xs text-muted-foreground">{T.appliesToEveryMonth}</p>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>{txt.common.cancel}</Button>
          <Button onClick={() => void save(() => setRowAccount(store, row.id, accountId || null))} disabled={busy || third != null}>{txt.common.save}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * "Usually paid…": the day and the method of a row's amounts, for every month. It moves no figure.
 */
export function RowPaidDialog({ row, tables, onClose }: Base) {
  const store = useStore()
  const usual = usualMethod(row, payContext(tables))?.id ?? null
  const [day, setDay] = useState<number | null>(row.payDay ?? null)
  const [methodId, setMethodId] = useState<string | null>(usual)
  const { error, busy, save } = useSave(onClose)
  /** An income row: the day its amounts arrive on, and no method. */
  const arrives = isArrivingRow(row)
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{arrives ? T.usuallyArrives : T.usuallyPaid}</DialogTitle>
          <DialogDescription>{T.row(row.name)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <UsualPaidFields titled tables={tables} day={day} methodId={methodId} onDay={setDay} onMethod={setMethodId} idPrefix="row-usual" arrives={arrives} says={arrives ? T.forEveryMonthOfIncome : T.forEveryMonthOf} />
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>{txt.common.cancel}</Button>
          <Button onClick={() => void save(() => setUsualPayment(store, row.id, { payDay: day, payMethodId: arrives ? null : methodId }))} disabled={busy}>{txt.common.save}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** "Paid by…": who usually pays a row's amounts. A mark: it moves no figure. */
export function RowPaidByDialog({ row, tables, onClose }: Base) {
  const store = useStore()
  const [paidBy, setValue] = useState<string | null>(row.paidBy ?? null)
  const { error, busy, save } = useSave(onClose)
  // what counts when the row says nothing: the owner of its usual method, else the household
  const follows = rowPayer({ ...row, paidBy: null }, payerContext(tables))
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{txt.common.paidBy}</DialogTitle>
          <DialogDescription>{T.row(row.name)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <TipLabel htmlFor="row-paid-by" help="row.paidBy">{txt.common.paidBy}</TipLabel>
            <PaidBySelect id="row-paid-by" className="w-full" adults={payingAdults(tables, row.paidBy)} value={paidBy} onChange={setValue} follows={follows} />
            <p className="text-xs text-muted-foreground">{txt.payments.fields.paidBySays}</p>
          </div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>{txt.common.cancel}</Button>
          <Button onClick={() => void save(() => setPaidBy(store, { level: 'row', rowId: row.id }, paidBy))} disabled={busy}>{txt.common.save}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Make this row mirror another row's amount month by month. */
export function RowFollowDialog({ row, tables, household, onClose }: Base) {
  const store = useStore()
  const rule = household.closingRule
  const candidates = sortRows(tables.rows.filter((r) => !r.deletedAt && r.id !== row.id && !r.archivedMonth && !r.followsRowId && !derivedRowReason(r, rule)), tables.categories)
  const [targetId, setTargetId] = useState(row.followsRowId ?? '')
  // shown to a tenth of a percent; an untouched field keeps the stored fraction exactly
  const seeded = String(Math.round((row.followShare ?? 1) * 1000) / 10)
  const [share, setShare] = useState(seeded)
  const { error, busy, save } = useSave(onClose)
  const third = thirdCurrencyOf(tables, row, { followsRowId: targetId || null })

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{T.followAnotherRow}</DialogTitle>
          <DialogDescription>{T.row(row.name)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="row-follows">{T.sameAmountAs}</Label>
            <NativeSelect id="row-follows" className="w-full" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              <option value="">{T.nothingItsOwnAmounts}</option>
              {SECTIONS.map((s) => {
                const list = candidates.filter((r) => r.section === s.key)
                return list.length ? (
                  <optgroup key={s.key} label={s.title}>
                    {list.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </optgroup>
                ) : null
              })}
            </NativeSelect>
            <p className="text-xs text-muted-foreground">
              {T.monthByMonthThis}
            </p>
            <Refusal text={third} />
          </div>
          {targetId && (
            <div className="space-y-1.5">
              <TipLabel htmlFor="row-follow-share" help="row.followShare">{T.share}</TipLabel>
              <Input id="row-follow-share" className="w-28" inputMode="decimal" value={share} onChange={(e) => setShare(e.target.value)} />
              <p className="text-xs text-muted-foreground">{T.n100MirrorsTheRow}</p>
            </div>
          )}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>{txt.common.cancel}</Button>
          <Button
            onClick={() => void save(async () => {
              const pct = Number(share.replace(',', '.'))
              if (targetId && !(pct > 0)) throw new Error(T.theShareMustBe)
              const fraction = share === seeded ? row.followShare : pct / 100
              await followRow(store, row.id, targetId || null, targetId ? fraction : null)
            })}
            disabled={busy || third != null}
          >{txt.common.save}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The currency this row's amounts are typed in; the grid shows the household-currency value beneath each one. */
export function RowCurrencyDialog({ row, tables, household, onClose }: Base) {
  const store = useStore()
  const base = household.baseCurrency
  const codes = currencyChoices(base, row.currency)
  const [ccy, setCcy] = useState(row.currency ?? base)
  const { error, busy, save } = useSave(onClose)
  const third = thirdCurrencyOf(tables, row, { currency: ccy === base ? null : ccy })

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{txt.common.currency}</DialogTitle>
          <DialogDescription>{T.row(row.name)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <TipLabel htmlFor="row-currency" help="row.currency">{T.amountsInThisRow}</TipLabel>
            <NativeSelect id="row-currency" className="w-full" value={ccy} onChange={(e) => setCcy(e.target.value)}>
              {codes.map((c) => <option key={c} value={c}>{currencyLabel(c, base)}</option>)}
            </NativeSelect>
            <p className="text-xs text-muted-foreground">{HELP['row.currency'].text}</p>
            <Refusal text={third} />
          </div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>{txt.common.cancel}</Button>
          <Button onClick={() => void save(() => updateRow(store, row.id, { currency: ccy === base ? null : ccy }))} disabled={busy || third != null}>{txt.common.save}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Take this spending row out of an income row: the income shows what is left, and the shares count the net. */
export function RowDeductionDialog({ row, tables, household, onClose }: Base) {
  const store = useStore()
  const rule = household.closingRule
  // live income rows; an archived one stays listed while this row is still deducted from it (the engine stops at its archive month)
  const incomes = sortRows(tables.rows.filter((r) => !r.deletedAt && r.section === 'income' && (!r.archivedMonth || r.id === row.deductedFromRowId) && !derivedRowReason(r, rule)), tables.categories)
  const [targetId, setTargetId] = useState(row.deductedFromRowId ?? '')
  const { error, busy, save } = useSave(onClose)

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{T.deductedFromAnIncome}</DialogTitle>
          <DialogDescription>{T.row(row.name)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <TipLabel htmlFor="row-deducted-from" help="row.deductedFrom">{T.thisExpenseIsTaken}</TipLabel>
            <NativeSelect id="row-deducted-from" className="w-full" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              <option value="">{T.nothingANormalExpense}</option>
              {incomes.map((r) => <option key={r.id} value={r.id}>{T.rowChoice(r.name, r.archivedMonth)}</option>)}
            </NativeSelect>
            <p className="text-xs text-muted-foreground">{T.theRowThenBelongs(HELP['row.deductedFrom'].text)}</p>
          </div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>{txt.common.cancel}</Button>
          <Button onClick={() => void save(async () => { if (targetId !== (row.deductedFromRowId ?? '')) await setRowDeductedFrom(store, row.id, targetId || null) })} disabled={busy}>{txt.common.save}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Who a row is for: the household, an adult, or a child, pet or thing. */
export function RowScopeDialog({ row, tables, onClose }: Base) {
  const store = useStore()
  const live = tables.entities.filter((e) => !e.deletedAt && (!e.archivedMonth || e.id === row.scope)).sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0))
  const adults = live.filter((e) => e.kind === 'adult')
  const others = live.filter((e) => e.kind !== 'adult')
  const [scope, setScope] = useState(row.scope)
  const { error, busy, save } = useSave(onClose)

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{T.belongsTo}</DialogTitle>
          <DialogDescription>{T.row(row.name)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <TipLabel htmlFor="row-belongs-to" help="row.belongsTo">{T.thisRowIsFor}</TipLabel>
            <NativeSelect id="row-belongs-to" className="w-full" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="shared">{T.theHouseholdShared}</option>
              {adults.length > 0 && <optgroup label={T.adults}>{adults.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</optgroup>}
              {others.length > 0 && <optgroup label={T.otherPeopleThings}>{others.map((e) => <option key={e.id} value={e.id}>{e.name} · {lower(ENTITY_KIND_LABEL[e.kind])}</option>)}</optgroup>}
            </NativeSelect>
            <p className="text-xs text-muted-foreground">{HELP['row.belongsTo'].text}</p>
          </div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>{txt.common.cancel}</Button>
          <Button onClick={() => void save(() => setRowScope(store, row.id, scope))} disabled={busy}>{txt.common.save}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
