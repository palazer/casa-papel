import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AmountHint } from '@/components/AmountHint'
import { InfoTip, TipLabel } from '@/components/InfoTip'
import { MonthField } from '@/components/MonthField'
import { NativeSelect } from '@/components/NativeSelect'
import { amountToInput, formatAmount, formatMonth, parseAmount } from '@/app/format'
import { saveError } from '@/app/saveError'
import { useStore } from '@/app/store'
import { DaySelect, MethodSelect } from '@/features/payments/PaidFields'
import { monthOfDate, planOpens, planStanding, solvePlan, type Account, type Household, type PlanFigure, type PlanFigures, type Row, type Tables } from '@/model'
import { addInstallmentPlan } from '@/store'
import { txt } from '@/i18n'

const T = txt.installments

const FIGURES: PlanFigure[] = ['payment', 'count', 'total']

interface Props {
  tables: Tables
  household: Household
  /** The category the payment row starts in: the one the plan was asked for from. */
  categoryId?: string | null
  onClose: () => void
  /** The plan was saved: its loan and the row that pays it. */
  onSaved?: (account: Account, row: Row) => void
}

/**
 * A new installment plan (DESIGN.md §8): what it is for, any two of payment, number of payments and total, and the
 * month of the first payment. The line under the fields says what saving makes of it before Save is pressed.
 */
export function InstallmentDialog({ tables, household, categoryId = null, onClose, onSaved }: Props) {
  const store = useStore()
  const ccy = household.baseCurrency
  const locale = household.locale
  const [today] = useState(() => monthOfDate())
  const [name, setName] = useState('')
  const [text, setText] = useState<Record<PlanFigure, string>>({ payment: '', count: '', total: '' })
  /** The figures somebody typed, the latest first: with two of them the third is worked out, and typing into it makes it one of the two. */
  const [typed, setTyped] = useState<PlanFigure[]>([])
  const [firstMonth, setFirstMonth] = useState<string>(today)
  const [category, setCategory] = useState(categoryId ?? '')
  const [payDay, setPayDay] = useState<number | null>(null)
  const [methodId, setMethodId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const categories = tables.categories.filter((c) => !c.deletedAt && c.section === 'expense').sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0))

  const read = (figure: PlanFigure): number | undefined => {
    const t = text[figure].trim()
    if (!t) return undefined
    if (figure === 'count') return /^\d+$/.test(t) ? Number(t) : NaN
    return parseAmount(t, ccy, locale) ?? NaN
  }
  const missing = typed.length === 2 ? FIGURES.find((f) => !typed.includes(f))! : null
  const known: Partial<PlanFigures> = Object.fromEntries(typed.map((f) => [f, read(f)]))
  const unreadable = typed.some((f) => Number.isNaN(known[f]))
  const figures = missing && !unreadable ? solvePlan(known, missing) : null
  /** What a field shows: what was typed into it, or what the other two come to. */
  const shown = (figure: PlanFigure): string => {
    if (figure !== missing) return text[figure]
    if (!figures) return ''
    return figure === 'count' ? String(figures.count) : amountToInput(figures[figure], ccy, locale)
  }
  const type = (figure: PlanFigure, value: string) => {
    setText((t) => ({ ...t, [figure]: value }))
    setTyped((list) => (value.trim() ? [figure, ...list.filter((f) => f !== figure)].slice(0, 2) : list.filter((f) => f !== figure)))
    setError(null)
  }

  const plan = figures && firstMonth ? { ...figures, firstMonth } : null
  const opens = plan ? planOpens(plan, today, household.startMonth) : null
  const standing = plan && opens ? planStanding(plan, opens) : null
  const money = (amount: number) => formatAmount(amount, ccy, locale)
  const lastPayment = figures ? figures.total - figures.payment * (figures.count - 1) : 0
  const problem = unreadable && typed.includes('count') && Number.isNaN(known.count) ? T.countIsWhole
    : missing && !unreadable && !figures ? T.doNotFit
    : standing && standing.left === 0 ? T.allPaid(formatMonth(standing.lastMonth, locale, 'long'))
    : null

  async function save() {
    if (!plan || busy) return
    setBusy(true)
    setError(null)
    try {
      const made = await addInstallmentPlan(store, { name, ...plan, categoryId: category || null, payDay, methodId })
      onSaved?.(made.account, made.row)
      onClose()
    } catch (e) {
      setError(saveError(e, T.couldNotAdd))
    } finally {
      setBusy(false)
    }
  }

  const amountField = (figure: 'payment' | 'total', label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`plan-${figure}`}>{label}</Label>
      <Input id={`plan-${figure}`} inputMode="decimal" value={shown(figure)} onChange={(e) => type(figure, e.target.value)} placeholder="0" data-worked-out={figure === missing || undefined} />
      {figure !== missing && <AmountHint text={text[figure]} currency={ccy} locale={locale} />}
    </div>
  )

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{T.title}</DialogTitle>
          <DialogDescription>{T.intro}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-3"><Label htmlFor="plan-name">{T.what}</Label><Input id="plan-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={T.whatExample} /></div>
          {amountField('payment', T.eachPayment(ccy))}
          <div className="space-y-1.5">
            <Label htmlFor="plan-count">{T.payments}</Label>
            <Input id="plan-count" inputMode="numeric" value={shown('count')} onChange={(e) => type('count', e.target.value)} placeholder="12" data-worked-out={missing === 'count' || undefined} />
          </div>
          {amountField('total', T.total(ccy))}
          <p className="-mt-1 flex items-center gap-1 text-xs text-muted-foreground sm:col-span-3">{T.twoGiveTheThird} <InfoTip help="installments.figures" /></p>
          <div className="space-y-1.5 sm:col-span-3">
            <TipLabel htmlFor="plan-first" help="installments.first">{T.firstPaymentIn}</TipLabel>
            <MonthField id="plan-first" className="sm:w-2/3" label={T.firstPaymentIn} value={firstMonth} onChange={setFirstMonth} locale={locale} />
            <p className="text-xs text-muted-foreground">{T.mayBeOver}</p>
          </div>
          {categories.length > 0 && (
            <div className="space-y-1.5 sm:col-span-3">
              <Label htmlFor="plan-category">{txt.common.category}</Label>
              <NativeSelect id="plan-category" className="w-full sm:w-2/3" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">{txt.common.noCategory}</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </NativeSelect>
              <p className="text-xs text-muted-foreground">{T.categoryHelp}</p>
            </div>
          )}
          {household.payments && (
            <div className="grid gap-3 sm:col-span-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
              <div className="space-y-1.5"><Label htmlFor="plan-day">{txt.common.paidOn}</Label><DaySelect id="plan-day" className="w-full" value={payDay} onChange={setPayDay} /></div>
              <div className="space-y-1.5"><Label htmlFor="plan-method">{txt.common.paidWith}</Label><MethodSelect id="plan-method" className="w-full" tables={tables} value={methodId} onChange={setMethodId} /></div>
            </div>
          )}
          {/* what saving makes of it: the plan in one line, or why it is none */}
          <div className="min-h-9 space-y-0.5 text-xs sm:col-span-3" data-testid="plan-summary">
            {problem ? <p className="text-destructive" role="alert">{problem}</p> : figures && standing && (
              <>
                <p className="font-medium tabular-nums">
                  {standing.paid > 0
                    ? T.summaryRunning(standing.left, figures.count, money(standing.owed), formatMonth(standing.lastMonth, locale, 'long'))
                    : T.summaryNew(figures.count, money(figures.total), formatMonth(standing.lastMonth, locale, 'long'))}
                </p>
                {lastPayment !== figures.payment && <p className="text-muted-foreground">{T.lastIsSmaller(money(lastPayment))}</p>}
              </>
            )}
          </div>
        </div>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>{txt.common.cancel}</Button>
          <Button disabled={busy || !name.trim() || !plan || !!problem} onClick={() => void save()}>{T.add}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
