import { GroupTabs } from '@/components/GroupTabs'
import { PageHeader } from '@/components/PageHeader'
import { RecurringList } from '@/features/recurring/RecurringList'
import { FxCard } from './FxCard'
import { HUES } from '@/app/hues'
import { InfoTip, TipLabel } from '@/components/InfoTip'
import { PoolsCard } from './PoolsCard'
import { PaymentMethodsCard } from './PaymentMethodsCard'
import { HouseholdAccountDialog } from './HouseholdAccountDialog'
import { CategoriesCard } from './CategoriesCard'
import { ArchivedRowsCard } from './ArchivedRowsCard'
import { RemoveDialog } from '@/features/remove/RemoveDialog'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Island } from '@/components/ui/island'
import { Label } from '@/components/ui/label'
import { Check } from '@/components/Check'
import { NativeSelect } from '@/components/NativeSelect'
import { localeExample, localeLabel, amountToInput, formatAmount, formatMonth, parseAmount, unreadableAmount } from '@/app/format'
import { AmountHint } from '@/components/AmountHint'
import { useStore } from '@/app/store'
import { activeHousehold, defaultMonths, useEngine, useTables } from '@/app/useEngine'
import {
  ENTITY_KIND_LABEL, ENTITY_TEMPLATES, monthOfDate, templateTitle,
  ACCOUNT_TYPE_INFO, ENTITY_KIND_HELP, type Account, type Entity, type EntityKind, type Household, type Tables,
  paymentsLeft, planOf,
} from '@/model'
import { addEntity, applyTemplates, restoreAccount, restoreEntity, restoredText, setAccountActual, setMonthlyDefault, setPaymentsOn, updateHousehold, type MonthlyDefaultScope, type Restored } from '@/store'
import { UndoNotice } from '@/components/UndoNotice'
import { useUndoNotice } from '@/app/useUndoNotice'
import { saveError, showSaveError } from '@/app/saveError'
import { lower, txt } from '@/i18n'

const T = txt.household.page

const LOCALES = ['en-IE', 'en-GB', 'en-US', 'de-DE', 'de-AT', 'tr-TR', 'fr-FR', 'es-ES', 'nl-NL', 'it-IT', 'pt-PT', 'sv-SE']
const ACCOUNT_TYPES = ACCOUNT_TYPE_INFO
const KINDS: EntityKind[] = ['adult', 'child', 'pet', 'vehicle', 'property', 'company', 'other']

/** The household's settings and its parts: people & things, accounts, virtual accounts, currency rates, schedules. A reading page: air islands. */
export function HouseholdScreen() {
  const store = useStore()
  const tables = useTables()
  const household = activeHousehold(tables)
  const months = useMemo(() => (household && tables ? defaultMonths(household, tables) : []), [household, tables])
  const engine = useEngine(tables, months)
  const [error, setError] = useState<string | null>(null)
  /** What a restore brought back, with the way back: it goes with the next change. */
  const notice = useUndoNotice(store)
  if (!tables || !household || !engine) return null
  const act = (fn: () => Promise<unknown>) => void fn().catch((e) => setError(saveError(e, txt.common.actionFailed)))
  const onRestored = (r: Restored) => notice.say(restoredText(r))
  const people = tables.entities.filter((e) => !e.deletedAt && !e.archivedMonth).length
  const accounts = tables.accounts.filter((a) => !a.deletedAt && !a.archivedMonth).length

  return (
    <div className="mx-auto max-w-3xl space-y-4 text-xs">
      <PageHeader title={txt.common.household} subline={T.headerLine(household.name, people, accounts)} notes={error && <p role="alert" className="text-destructive">{error}</p>} />
      <GroupTabs />
      <SettingsCard household={household} tables={tables} onSave={(p) => act(() => updateHousehold(store, p))} onBuffer={(value, scope) => { const saving = setMonthlyDefault(store, value, scope, monthOfDate()); act(() => saving); return saving }} onPayments={(on) => act(() => setPaymentsOn(store, on))} />
      <EntitiesCard household={household} tables={tables} entities={tables.entities.filter((e) => !e.deletedAt)} onError={setError} onRestored={onRestored} />
      <AccountsCard household={household} tables={tables} accounts={tables.accounts.filter((a) => !a.deletedAt)} entities={tables.entities} engine={engine} months={months} onError={setError} onRestored={onRestored} />
      {household.payments && <PaymentMethodsCard tables={tables} onError={setError} />}
      <PoolsCard household={household} tables={tables} engine={engine} onError={setError} onRestored={onRestored} />
      <CategoriesCard household={household} tables={tables} onError={setError} />
      <ArchivedRowsCard household={household} tables={tables} onError={setError} onRestored={onRestored} />
      <FxCard household={household} tables={tables} months={months} onError={setError} />
      <Island air tone={HUES.transfer} title={T.schedules} description={T.recurringPaymentsAndIncomes}>
        <RecurringList engine={engine} />
      </Island>
      {notice.notice && <UndoNotice text={notice.notice} onUndo={() => act(() => store.undo())} onDismiss={notice.clear} />}
    </div>
  )
}

function SettingsCard({ household: h, tables, onSave, onBuffer, onPayments }: { household: Household; tables: Tables; onSave: (p: Partial<Household>) => void; onBuffer: (value: number, scope: MonthlyDefaultScope) => Promise<unknown>; onPayments: (on: boolean) => void }) {
  const thisMonth = monthOfDate()
  const state = tables.monthStates.find((s) => s.month === thisMonth)
  /** The cash buffer this month: its own value when the month has one, else the household's. */
  const bufferNow = state?.cashBufferOverride ?? h.cashBuffer
  const [name, setName] = useState(h.name)
  const [scope, setScope] = useState<MonthlyDefaultScope>('from-now-on')
  const [buffer, setBuffer] = useState(amountToInput(bufferNow, h.baseCurrency, h.locale))
  const [bufferError, setBufferError] = useState<string | null>(null)
  /** Saved when the field is left; what cannot be read is said under it and nothing is saved. */
  const saveBuffer = () => {
    const v = buffer.trim() ? parseAmount(buffer, h.baseCurrency, h.locale) : 0
    if (v == null) return setBufferError(unreadableAmount(buffer))
    // not saved (Cancel at the question about the past, or refused): the field shows what is stored again
    if (v !== bufferNow) void onBuffer(v, scope).catch(() => setBuffer(amountToInput(bufferNow, h.baseCurrency, h.locale)))
  }
  return (
    <Island air title={T.householdSettings}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="s-name">{T.householdName}</Label>
          <Input id="s-name" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== h.name && onSave({ name: name.trim() })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="s-locale">{T.numberFormat}</Label>
          <NativeSelect id="s-locale" className="w-full" value={h.locale} onChange={(e) => onSave({ locale: e.target.value })}>{LOCALES.map((l) => <option key={l} value={l}>{localeLabel(l)} — {localeExample(l)}</option>)}</NativeSelect>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <TipLabel htmlFor="s-buffer" help="household.buffer">{T.cashKeptInThe(h.baseCurrency)}</TipLabel>
          <Input id="s-buffer" className="sm:w-64" inputMode="decimal" value={buffer} aria-invalid={bufferError ? true : undefined} onChange={(e) => { setBufferError(null); setBuffer(e.target.value) }} onBlur={saveBuffer} />
          <AmountHint text={buffer} currency={h.baseCurrency} locale={h.locale} />
          {bufferError && <p role="alert" className="text-xs text-destructive">{bufferError}</p>}
          {bufferNow !== h.cashBuffer && <p className="text-muted-foreground">{T.thisMonthDefault(formatAmount(bufferNow, h.baseCurrency, h.locale), formatAmount(h.cashBuffer, h.baseCurrency, h.locale))}</p>}
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <TipLabel htmlFor="s-scope" help="household.bufferScope">{T.cashBufferChangesApply}</TipLabel>
          <NativeSelect id="s-scope" className="w-full" value={scope} onChange={(e) => setScope(e.target.value as MonthlyDefaultScope)}>
            <option value="from-now-on">{T.thisAndFollowingMonths}</option>
            <option value="this-month">{txt.common.onlyThisMonth}</option>
            <option value="all-months">{T.allMonthsPastIncluded}</option>
          </NativeSelect>
          <p className="text-muted-foreground">{T.thisMonthIs(formatMonth(thisMonth, h.locale))}</p>
        </div>
        <div className="sm:col-span-2">
          <Check label={T.showExpensesAsNegative} checked={h.displayExpensesNegative} onChange={(e) => onSave({ displayExpensesNegative: e.target.checked })} />
        </div>
        <div className="flex items-center gap-1 sm:col-span-2">
          <Check label={T.planPaymentsByDay} checked={!!h.payments} onChange={(e) => onPayments(e.target.checked)} />
          <InfoTip help="payments.switch" />
        </div>
        <p className="text-muted-foreground sm:col-span-2">{T.baseCurrencyFirstMonth(h.baseCurrency, formatMonth(h.startMonth, h.locale))}</p>
      </div>
    </Island>
  )
}

function EntitiesCard({ household, tables, entities: allEntities, onError, onRestored }: { household: Household; tables: Tables; entities: Entity[]; onError: (m: string) => void; onRestored: (r: Restored) => void }) {
  const store = useStore()
  const [kind, setKind] = useState<EntityKind>('adult')
  const [name, setName] = useState('')
  const [templatesFor, setTemplatesFor] = useState<Entity | null>(null)
  const [removing, setRemoving] = useState<Entity | null>(null)
  const entities = allEntities.filter((e) => !e.archivedMonth)
  const archived = allEntities.filter((e) => e.archivedMonth)
  const act = (fn: () => Promise<unknown>) => void fn().catch(showSaveError(onError, txt.common.actionFailed))
  const add = () => {
    act(() => addEntity(store, { kind, name: name.trim() }))
    setName('')
  }

  return (
    <Island air title={T.peopleThings} description={T.whoAndWhatThe}>
      <div className="space-y-4">
        <ul className="divide-y divide-border/60">
          {entities.map((e) => (
            <li key={e.id} className="flex min-h-8 flex-wrap items-center gap-2 py-1">
              <Chip tone="zinc">{lower(ENTITY_KIND_LABEL[e.kind])}</Chip>
              <span className="font-medium">{e.name}</span>
              <span className="ml-auto flex gap-1">
                <Button size="xs" variant="outline" onClick={() => setTemplatesFor(e)}>{T.suggestedRows}</Button>
                <Button size="xs" variant="ghost" onClick={() => setRemoving(e)}>{txt.common.archiveOrDelete}</Button>
              </span>
            </li>
          ))}
          {entities.length === 0 && <li className="py-1 text-muted-foreground">{T.nobodyYet}</li>}
        </ul>
        {archived.length > 0 && (
          <div className="space-y-1">
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{T.archived} <InfoTip help="household.archived" /></p>
            <ul className="divide-y divide-border/60">
              {archived.map((e) => (
                <li key={e.id} className="flex min-h-8 flex-wrap items-center gap-2 py-1 text-muted-foreground">
                  <Chip tone="zinc">{lower(ENTITY_KIND_LABEL[e.kind])}</Chip>
                  <span>{e.name}</span>
                  <span>{T.since(formatMonth(e.archivedMonth!, household.locale))}</span>
                  <Button size="xs" variant="outline" className="ml-auto" onClick={() => act(async () => onRestored(await restoreEntity(store, e.id)))}>{txt.common.restore}</Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {KINDS.map((k) => (
              <Button key={k} size="xs" variant={kind === k ? 'default' : 'outline'} aria-pressed={kind === k} title={ENTITY_KIND_HELP[k]} onClick={() => setKind(k)}>{T.addKind(lower(ENTITY_KIND_LABEL[k]))}</Button>
            ))}
          </div>
          <p className="text-muted-foreground">{ENTITY_KIND_HELP[kind]}</p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <Label htmlFor="e-name">{T.nameOfKind(ENTITY_KIND_LABEL[kind])}</Label>
              <Input id="e-name" className="w-44" value={name} placeholder={kind === 'property' ? T.eGFlatElm : txt.common.name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) add() }} />
            </div>
            <Button size="sm" disabled={!name.trim()} onClick={add}>{txt.common.add}</Button>
          </div>
        </div>
        {templatesFor && <TemplatesDialog entity={templatesFor} onClose={() => setTemplatesFor(null)} onError={onError} />}
        {removing && <RemoveDialog target={{ kind: 'entity', id: removing.id }} tables={tables} household={household} onClose={() => setRemoving(null)} />}
      </div>
    </Island>
  )
}

function TemplatesDialog({ entity, onClose, onError }: { entity: Entity; onClose: () => void; onError: (m: string) => void }) {
  const store = useStore()
  const all = ENTITY_TEMPLATES[entity.kind]
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(all.filter((t) => t.recommended).map((t) => t.key)))
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{T.suggestedRowsFor(entity.name)}</DialogTitle>
          <DialogDescription>{T.tickWhatAppliesRows}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          {all.map((t) => <Check key={t.key} label={templateTitle(t, entity.name)} checked={chosen.has(t.key)} onChange={(e) => { const s = new Set(chosen); if (e.target.checked) s.add(t.key); else s.delete(t.key); setChosen(s) }} />)}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{txt.common.cancel}</Button>
          <Button disabled={chosen.size === 0} onClick={() => { applyTemplates(store, [...chosen], entity.id).then(onClose).catch(showSaveError(onError, T.failed)) }}>{T.addRows(chosen.size)}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AccountsCard({ household, tables, accounts: allAccounts, entities, engine, months, onError, onRestored }: { household: Household; tables: Tables; accounts: Account[]; entities: Entity[]; engine: ReturnType<typeof useEngine>; months: string[]; onError: (m: string) => void; onRestored: (r: Restored) => void }) {
  const store = useStore()
  const [editing, setEditing] = useState<Account | 'new' | null>(null)
  const [removing, setRemoving] = useState<Account | null>(null)
  const [actualsFor, setActualsFor] = useState<string | null>(null)
  const { locale, baseCurrency } = household
  const accounts = allAccounts.filter((a) => !a.archivedMonth)
  const archived = allAccounts.filter((a) => a.archivedMonth)
  const act = (fn: () => Promise<unknown>) => void fn().catch(showSaveError(onError, txt.common.actionFailed))
  return (
    <Island air tone={HUES.worth} title={txt.common.accounts} description={T.savingsAccountsGetA}>
      <div className="space-y-3">
        <ul className="divide-y divide-border/60">
          {accounts.map((a) => {
            // an installment plan says what it is, and how many payments what is owed now still takes
            const plan = planOf(a)
            const owed = plan ? engine?.accounts[a.id]?.months[monthOfDate()]?.balance : undefined
            return (
            <li key={a.id} className="py-1">
              <div className="flex min-h-6 flex-wrap items-center gap-2">
                <Chip tone="zinc">{lower(plan ? txt.installments.kind : ACCOUNT_TYPES.find((t) => t.value === a.type)?.label ?? a.type)}</Chip>
                <span className="font-medium">{a.name}</span>
                {plan && owed != null && <span className="tabular-nums text-muted-foreground" data-installments>{txt.statement.line.installmentsLeft(paymentsLeft(plan, owed), plan.count)}</span>}
                <span className="text-muted-foreground">{T.accountLine(a.currency, a.ownerEntityId ? entities.find((e) => e.id === a.ownerEntityId)?.name ?? '' : null, formatAmount(a.openingBalance, a.currency, locale), formatMonth(a.openingMonth, locale))}</span>
                <span className="ml-auto flex gap-1">
                  {(a.type === 'savings' || a.type === 'investment') && a.tracked && <Button size="xs" variant="outline" onClick={() => setActualsFor(actualsFor === a.id ? null : a.id)}>{T.realBalances}</Button>}
                  <Button size="xs" variant="ghost" onClick={() => setEditing(a)}>{txt.common.edit}</Button>
                </span>
              </div>
              {actualsFor === a.id && engine && (
                <table className="mt-2 w-full">
                  <thead><tr className="text-muted-foreground"><th className="py-1 text-left font-semibold">{txt.common.month}</th><th className="text-right font-semibold">{T.computed}</th><th className="text-right font-semibold">{T.realBalance}</th></tr></thead>
                  <tbody>
                    {months.filter((m) => m <= monthOfDate()).slice(-12).map((m) => {
                      const r = engine.accounts[a.id]?.months[m]
                      return (
                        <tr key={m}>
                          <td className="py-0.5">{formatMonth(m, locale)}</td>
                          <td className="text-right tabular-nums">{r ? formatAmount(r.computed, a.currency, locale) : ''}</td>
                          <td className="text-right">
                            <Input
                              aria-label={T.realBalanceIn(formatMonth(m, locale))} className="ml-auto h-6 w-36 text-right" inputMode="decimal"
                              // a real 0 is written out: an empty field means "no real balance", and leaving it would clear one
                              defaultValue={r?.entered ? (r.balance === 0 ? '0' : amountToInput(r.balance, a.currency, locale)) : ''}
                              placeholder={T.sameAsComputed}
                              onBlur={(e) => {
                                const typed = e.target.value
                                const v = typed.trim() ? parseAmount(typed, a.currency, locale) : null
                                // what cannot be read is said and nothing is written: an empty field alone clears the real balance
                                if (typed.trim() && v == null) return onError(unreadableAmount(typed))
                                setAccountActual(store, a.id, m, v).catch(showSaveError(onError, T.failed))
                              }}
                            />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </li>
            )
          })}
        </ul>
        {archived.length > 0 && (
          <div className="space-y-1">
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{T.archived} <InfoTip help="household.archived" /></p>
            <ul className="divide-y divide-border/60">
              {archived.map((a) => (
                <li key={a.id} className="flex min-h-8 flex-wrap items-center gap-2 py-1 text-muted-foreground">
                  <Chip tone="zinc">{lower(ACCOUNT_TYPES.find((t) => t.value === a.type)?.label ?? a.type)}</Chip>
                  <span>{a.name}</span>
                  <span>{T.since(formatMonth(a.archivedMonth!, locale))}</span>
                  <Button size="xs" variant="outline" className="ml-auto" onClick={() => act(async () => onRestored(await restoreAccount(store, a.id)))}>{txt.common.restore}</Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <Button variant="outline" size="xs" onClick={() => setEditing('new')}>{T.addAccount}</Button>
        {editing && (
          <HouseholdAccountDialog
            account={editing === 'new' ? null : editing} entities={entities} baseCurrency={baseCurrency} locale={locale} startMonth={household.startMonth} rows={tables.rows}
            onClose={() => setEditing(null)} onRemove={editing !== 'new' ? () => { setRemoving(editing); setEditing(null) } : undefined}
          />
        )}
        {removing && <RemoveDialog target={{ kind: 'account', id: removing.id }} tables={tables} household={household} onClose={() => setRemoving(null)} />}
      </div>
    </Island>
  )
}
