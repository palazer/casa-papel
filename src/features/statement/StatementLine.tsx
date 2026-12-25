import type { ReactNode } from 'react'
import { ArrowDownToLine, Banknote, ChevronRight, CircleSlash, Equal, Link2, Link2Off, Repeat, Target, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { InfoTip } from '@/components/InfoTip'
import { BLOCK, DragGrip, HOLD, HOLDABLE, LINE, takesIn, type Movable, type TakesIn } from '@/components/reorder'
import { Tick } from '@/components/Tick'
import { cn } from '@/lib/utils'
import { ESTIMATE_SHADE, ruleText, type DoneState } from '@/app/display'
import { formatAmount, formatMonth, formatPercent, formatShare, ordinalDay } from '@/app/format'
import type { HelpKey } from '@/app/help'
import { HUES, type Hue } from '@/app/hues'
import type { GoalProgress, StatementHue, StatementLine as Line } from '@/engine'
import { CHEVRON_SLOT, LEAD_HANG, LEAD_PAD, LOCKED, TICK_GAP, TICK_SLOT } from './lead'
import { txt } from '@/i18n'

const T = txt.statement.line

/** What every line of a side needs to draw itself. The working parts are optional: a side without them is read-only. */
export interface LineContext {
  locale: string
  /** The household currency. */
  ccy: string
  /** The position's sides carry a change column beside the balance. */
  withChange: boolean
  isOpen: (line: Line) => boolean
  onToggle: (line: Line) => void
  goalText: (g: GoalProgress) => { text: string; cls: string }
  /** How much of a row or an item is done; null when there is nothing to tick. Leave out for a side without ticks. */
  doneOf?: (line: Line) => { done: number; total: number; state: DoneState } | null
  onTick?: (line: Line, done: boolean) => void
  /** A line's day was pressed: open the month's payments at that line. Without it the day is only read. */
  onDay?: (line: Line) => void
  /** Open a row's dialog: its amount and, where it can carry one, its rule. */
  onEdit?: (rowId: string) => void
  /** The line (or row) a tick is being saved for. */
  busy?: string | null
  /** What sits at the foot of a group or an opened category: the controls that add a row or a category there. */
  footer?: (line: Line) => ReactNode
  /** Set a goal on a line that can have one, or edit the one it has. */
  onGoal?: (line: Line, goal?: GoalProgress) => void
  /** Enter what an account really held at the end of the month. */
  onBalance?: (accountId: string) => void
  /** The same for the line of the current accounts, which takes a balance for each of them. */
  onCurrentBalance?: () => void
  /** Set or change a category's estimate; "Not broken down yet" opens it too. */
  onEstimate?: (categoryId: string) => void
  /** The rule symbol on an account or a virtual account: open the dialog of the row that fills it. Leave out to show the rule without the button. */
  onRule?: (line: Line) => void
  /** The link symbol: go to the other end of a linked money flow. Leave out to show the symbol without the button. */
  onLink?: (line: Line) => void
  /** The open link on a loan or card that no row pays off: add that row. Leave out where nothing can be added. */
  onLinkOpen?: (line: Line) => void
  /** The lines the page has just moved to from a link symbol: marked for a moment. */
  marked?: ReadonlySet<string> | null
  /** The guided setup: a top line (a group, an account) that is not part of the step it is on. It is dimmed and cannot be used. */
  locked?: (line: Line) => boolean
  /** Top up a virtual account that is short this month. */
  onTopUp?: (poolId: string) => void
  /** The "…" after a row's name: the Grid's row menu (rename, category, archive or delete, …). */
  rowMenu?: (rowId: string) => ReactNode
  /** The "…" after any other line's name: a category's menu, or the way into an account's or virtual account's dialog. */
  menu?: (line: Line) => ReactNode
  /**
   * What pressing a line that is no row opens: the dialog of the account or virtual account it stands for (the one its
   * "…" calls "Edit…"). Null for a line that stands for neither; leave out on a side whose lines open nothing.
   */
  onOpen?: (line: Line) => (() => void) | null
  /** A line that can be put in another place: what it is, and the lines it can stand among. Null for one that stays where it is. */
  movable?: (line: Line, parent?: Line) => Movable | null
  /** A heading a dragged line can be dropped on: the list that stands under it. */
  takesIn?: (line: Line) => TakesIn | null
  /** A loan that is paid off: take it off the list, or keep it. Leave out to say that it is paid off without asking. */
  onPaidOff?: (line: Line, answer: 'take-off' | 'keep') => void
}

const HUE: Record<StatementHue, Hue> = { income: HUES.income, expense: HUES.expense, transfer: HUES.transfer, worth: HUES.worth, pool: HUES.pool }

/** Lines that explain themselves behind an (i). */
const TIP: Record<string, HelpKey> = {
  main: 'statement.mainAccount',
  free: 'statement.free',
  'net-worth': 'statement.netWorth',
  expenses: 'statement.expenses',
  'set-aside': 'statement.setAside',
  'from-accounts': 'statement.fromAccounts',
}

/**
 * Left padding by level. A group's lines stay on its level (their chevron slot indents them); anything else opens one
 * level in. From `md` up every line has 8 px more: the place of its grip, just before its first column (`GRIP_AT`).
 */
const INDENT = ['pl-2 md:pl-4', 'pl-7 md:pl-9', 'pl-12 md:pl-14', 'pl-16 md:pl-18']
const GRIP_AT = ['left-0', 'left-5', 'left-10', 'left-14']
/** A line's grip: shown while the line is hovered or the grip has the focus. A finger holds the line itself, so it sees none. */
const GRIP = 'absolute inset-y-0 z-10 w-2 opacity-0 group-hover/line:opacity-100 focus-visible:opacity-100 md:w-4 pointer-coarse:pointer-events-none pointer-coarse:group-hover/line:opacity-0 pointer-coarse:focus-visible:opacity-100'
export const CHANGE_COL = 'w-20 shrink-0 text-right tabular-nums md:w-24'
export const AMOUNT_COL = 'w-24 shrink-0 text-right tabular-nums md:w-28'
/**
 * A line's "…": 20 px so the line keeps its height, shown while the line is hovered or the control has the focus, and
 * always (and finger-sized) where the pointer is a finger.
 */
export const LINE_MENU = 'size-5 opacity-0 group-hover/line:opacity-100 focus:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 pointer-coarse:size-8 pointer-coarse:opacity-100'
const ROW = 'flex min-h-11 items-center gap-1.5 pr-2 text-sm md:min-h-7 md:text-xs'
/** The name with its tags: one line where there is room, the tags on a second line, under the name, where there is not. */
const LABEL = 'flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5 py-1'
/** A control on a line whose own button covers the whole line: it stays above that button. */
export const ABOVE = 'relative z-10'
/** That button: its name is what is read, and it reaches over the whole line (the line is `relative`). */
export const STRETCHED = 'rounded text-left outline-none after:absolute after:inset-0 after:rounded focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring'
/** The line the page has just moved to from a link symbol (DESIGN.md §7): the focus ring's colour, never the lime. */
const MARKED = 'bg-muted ring-2 ring-inset ring-ring'
/** The line that is being dragged, where it still stands. */
const DRAGGED = 'data-dragged:opacity-40'

export function changeText(change: number, ccy: string, locale: string): string {
  return change === 0 ? '·' : formatAmount(change, ccy, locale, { sign: 'exceptZero' })
}

export function StatementLines({ lines, level, ctx, parent }: { lines: Line[]; level: number; ctx: LineContext; parent?: Line }) {
  return (
    <ul className="divide-y divide-border/60">
      {lines.map((l) => <StatementLineItem key={l.id} line={l} level={level} ctx={ctx} parent={parent} />)}
    </ul>
  )
}

/**
 * One line of the Statement (DESIGN.md §7). A group is a heading on its hue's tint that folds away with everything
 * under it, its total staying on the heading; a category, an account or an itemized row opens as an accordion; a row
 * and its items carry a tick and open the row's one dialog; everything else is a name, its tags and its amount. A
 * transfer that feeds an account, and that account, carry the rule symbol.
 */
function StatementLineItem({ line, level, ctx, parent }: { line: Line; level: number; ctx: LineContext; parent?: Line }) {
  const { locale, ccy } = ctx
  const group = line.kind === 'group'
  // a heading inside a heading ("Installments" under "Debts") keeps its hue in the name and leaves the tint to the one above
  const nested = group && parent?.kind === 'group'
  const item = line.kind === 'item'
  const rowLike = line.kind === 'row' || item
  const foot = (group || line.kind === 'category') ? ctx.footer?.(line) : null
  // a group and a category open even while they are empty: the first row is added inside them
  const expandable = line.children.length > 0 || !!line.goals?.length || !!foot
  // a goal is not started on something that is archived: the goal dialog would have nothing to attach it to
  // a current account listed under the line that counts them together has no balance of its own to set a goal for;
  // an account left out of net worth is in no sum too, but its balance is its own
  const canGoal = !!ctx.onGoal && !line.archived && (line.kind === 'pool' || (line.kind === 'account' && !!line.accountId && (!line.memo || !!line.outside)) || line.id === 'net-worth')
  const open = expandable && ctx.isOpen(line)
  const listId = `st-${line.id}`
  const hue = line.hue ? HUE[line.hue] : undefined
  // grey: a note, what is left out of the sums, a skipped item, and what is on a schedule and does not land this month
  // what is in no sum is grey, except an account: it is listed under its heading as what it is
  const quiet = line.kind === 'note' || (line.memo && line.kind !== 'account') || line.skipped || !!line.resting
  const tip = TIP[line.id]
  const marked = !!ctx.marked?.has(line.id)
  // only a top line is asked: what is under it is locked with it
  const locked = level === 0 && !!ctx.locked?.(line)
  const inner = group ? level : level + 1
  const pad = INDENT[Math.min(level, INDENT.length - 1)]
  const movable = ctx.movable?.(line, parent) ?? null
  const grip = movable && <DragGrip item={movable} className={cn(GRIP, GRIP_AT[Math.min(level, GRIP_AT.length - 1)])} />
  /** What the line's button carries where a finger may be held on it. */
  const hold = movable ? HOLD : {}
  /** A row shown under its account's name keeps its own name in what its controls are called. */
  const nameOf = (l: Line) => (l.ownName ? `${l.label}, ${l.ownName}` : l.label)
  /** An item is named with its row, so every tick and button on the page has a name of its own. */
  const fullLabel = item && parent ? `${nameOf(parent)}: ${line.label}` : nameOf(line)

  // a scheduled line with nothing this month shows what it brings when it lands, in grey; it is in no sum
  const upcomingText = line.empty && line.upcoming ? formatAmount(line.upcoming.amount, line.upcoming.currency, locale) : null
  const amountText = line.empty ? upcomingText ?? '·' : formatAmount(line.amount, line.currency ?? ccy, locale)
  const shaded = !!line.estimate && !line.empty
  const amount = (
    <span
      className={cn(
        AMOUNT_COL,
        group && 'font-medium',
        line.empty && 'text-muted-foreground/40',
        quiet && 'text-muted-foreground',
        line.amount < 0 && !line.empty && line.kind !== 'note' && 'text-expense',
        line.skipped && 'line-through',
      )}
    >
      {/* the negative margin keeps the shaded digits in their column */}
      {shaded ? <span data-estimate className={cn('-mr-1', ESTIMATE_SHADE)}>{amountText}</span> : amountText}
    </span>
  )
  const nameLook = cn('min-w-0 truncate', group && cn('font-semibold', hue?.text), (line.kind === 'category' || line.kind === 'account' || line.kind === 'source') && 'font-medium', quiet && 'text-muted-foreground', line.skipped && 'line-through')
  const name = <span className={nameLook}>{line.label}</span>
  const tags = (
    <>
      {/* left out of net worth: the mark says why the figures are grey and why the sums above pass the line by */}
      {line.outside && (
        <span role="img" aria-label={T.notInNetWorth} title={T.notInNetWorth2} className="inline-flex shrink-0" data-outside>
          <CircleSlash className="size-3 text-muted-foreground" aria-hidden />
        </span>
      )}
      {/* on a schedule: an item a schedule posted, and the row that has one, also in a month where nothing lands */}
      {line.scheduled && (
        <span role="img" aria-label={line.repeats ? T.repeatsWhen(line.repeats) : txt.common.repeats} title={line.repeats ? T.repeatsWhen(line.repeats) : txt.common.repeats} className="inline-flex shrink-0" data-repeats>
          <Repeat className="size-3 text-muted-foreground" aria-hidden />
        </span>
      )}
      {/* the day it goes out on, while payments are planned by day: quiet, and the way to the month's payments */}
      {line.day != null && (ctx.onDay ? (
        <button
          type="button" data-day aria-label={T.paidOnShow(ordinalDay(line.day))} title={T.paidOnPress(ordinalDay(line.day))} onClick={() => ctx.onDay!(line)}
          className={cn(ABOVE, 'shrink-0 rounded text-[11px] tabular-nums text-muted-foreground outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:-my-2 pointer-coarse:py-2')}
        >
          {ordinalDay(line.day)}
        </button>
      ) : <span data-day className="shrink-0 text-[11px] tabular-nums text-muted-foreground" title={T.paidOnThe(ordinalDay(line.day))}>{ordinalDay(line.day)}</span>)}
      {line.nextDue && <span className="shrink-0 text-[11px] text-muted-foreground">{T.nextIn(formatMonth(line.nextDue, locale))}</span>}
      {line.accountKind && <span className="shrink-0 text-[11px] text-muted-foreground">{line.accountKind}</span>}
      {line.native && (
        <>
          <Chip tone="zinc">{line.native.currency}</Chip>
          <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{formatAmount(line.native.amount, line.native.currency, locale)}</span>
        </>
      )}
      {line.missingRate && <Chip tone="rose">{T.noRate}</Chip>}
      {line.net != null && <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{T.net(formatAmount(line.net, ccy, locale))}</span>}
      {line.budget != null && <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{T.estimate(formatAmount(line.budget, ccy, locale))}</span>}
      {/* who pays ("Paid by"): on the row where its amounts agree, else on the item; an item says it only where the row does not */}
      {line.payer && !(item && parent?.payer) && <span className="shrink-0 text-[11px] text-muted-foreground" data-payer>{T.paysIt(line.payer)}</span>}
      {line.chip && <Chip tone="zinc">{line.chip}</Chip>}
      {/* an installment plan: how many payments what is still owed takes */}
      {line.installments && line.installments.left > 0 && <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground" data-installments>{T.installmentsLeft(line.installments.left, line.installments.of)}</span>}
      {/* a payment to a loan that counts for less than was planned: what was planned, beside the "paid off" chip */}
      {line.planned && <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground" data-planned>{T.planned(formatAmount(line.planned.amount, line.planned.currency, locale))}</span>}
      {!!line.paidFor?.length && <span className="min-w-0 max-w-64 truncate text-[11px] text-muted-foreground" title={line.paidFor.join(', ')}>{T.paidFor(line.paidFor.join(', '))}</span>}
      {line.ownName && <span className="min-w-0 max-w-64 truncate text-[11px] text-muted-foreground" title={line.ownName}>{line.ownName}</span>}
      {line.note && <span className="min-w-0 max-w-64 truncate text-[11px] text-muted-foreground" title={line.note}>{line.note}</span>}
      {line.short != null && line.kind === 'pool' && <Chip tone="rose">{T.short(formatAmount(line.short, ccy, locale))}</Chip>}
      {line.short != null && line.kind === 'source' && (
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{T.moreThanItHeld(formatAmount(line.short, ccy, locale), line.shortFrom)}</span>
      )}
      {line.adjustment != null && <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{T.enteredAgainstThePlan(formatAmount(line.adjustment, ccy, locale, { sign: 'exceptZero' }))}</span>}
      {line.skipped && <Chip tone="zinc">{T.skipped}</Chip>}
      {line.goals?.map((g) => <GoalMark key={g.goal.id} goal={g} locale={locale} />)}
    </>
  )
  const below = open && (line.children.length > 0 || !!line.goals?.length || !!foot) && (
    <div id={listId} className="divide-y divide-border/60 border-t border-border/60">
      {!!line.goals?.length && <GoalDetail goals={line.goals} line={line} level={inner} ctx={ctx} />}
      {line.children.length > 0 && <StatementLines lines={line.children} level={inner} ctx={ctx} parent={line} />}
      {foot && <div className={cn('flex flex-wrap items-center gap-x-1 gap-y-1 py-1 pr-2 text-xs', INDENT[Math.min(inner, INDENT.length - 1)])}>{foot}</div>}
    </div>
  )

  if (rowLike) {
    const working = !!ctx.doneOf
    const d = working ? ctx.doneOf!(line) : null
    // one dialog per row: a line the app works out opens it too when a rule does the working out (the dialog then
    // shows the rule); any other automatic line has nothing to change
    const editable = !!ctx.onEdit && !!line.rowId && (!line.automatic || !!line.rule)
    // what is left of a category's estimate is worked out, so the line opens the estimate it comes from
    const estimateOf = ctx.onEstimate ? line.estimateFor : undefined
    const busy = ctx.busy != null && (ctx.busy === line.id || ctx.busy === line.rowId || ctx.busy.startsWith(`${line.rowId}:`))
    const comes = upcomingText && line.nextDue ? T.comesNext(upcomingText, formatMonth(line.nextDue, locale)) : ''
    const said = T.said(fullLabel, line.empty, comes, amountText, shaded)
    // a row carries its menu; what is left of an estimate is not a row of its own
    const menu = line.kind === 'row' && line.rowId && line.estimateFor == null ? ctx.rowMenu?.(line.rowId) : null
    const press = estimateOf ? () => ctx.onEstimate!(estimateOf) : editable ? () => ctx.onEdit!(line.rowId!) : null
    // A line that opens something can hold more controls: the rule symbol, the menu. So the line's button is its name,
    // stretched over the whole line, and the other controls sit above it. The rule symbol opens the same dialog: it
    // stays a button so that it says the rule when it is pointed at or read out.
    const main = press ? (
      <div className="relative -mr-2 flex min-w-0 flex-1 items-center gap-1.5 self-stretch rounded pr-2 hover:bg-muted">
        <span className={LABEL}>
          <button
            type="button" aria-label={said} onClick={press} {...hold}
            className={cn('min-w-0 truncate rounded text-left outline-none after:absolute after:inset-0 after:rounded focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring', quiet && 'text-muted-foreground', line.skipped && 'line-through')}
          >
            {line.label}
          </button>
          {tags}
          <LinkMark line={line} ctx={ctx} className={ABOVE} />
          {line.rule && <RuleMark line={line} ctx={{ ...ctx, onRule: press }} className={ABOVE} />}
          {menu && <span className={cn(ABOVE, 'inline-flex')}>{menu}</span>}
        </span>
        {amount}
      </div>
    ) : (
      <>
        <span className={LABEL}>
          {name}
          {tags}
          <LinkMark line={line} ctx={ctx} />
          {line.rule && <RuleMark line={line} ctx={{ ...ctx, onRule: undefined }} />}
          {menu}
        </span>
        {amount}
      </>
    )
    return (
      <li {...BLOCK} inert={locked || undefined} className={cn(DRAGGED, locked && LOCKED)}>
        <div {...LINE} className={cn(ROW, pad, 'group/line', movable && ['relative', HOLDABLE], item && 'bg-muted/20', marked && MARKED)} data-line={line.id} data-marked={marked || undefined} data-resting={line.resting || undefined}>
          {expandable ? (
            <button
              type="button" aria-label={T.itemsOf(nameOf(line))} aria-expanded={open} aria-controls={listId} onClick={() => ctx.onToggle(line)}
              className={cn(CHEVRON_SLOT, 'rounded outline-none focus-visible:ring-2 focus-visible:ring-ring')}
            >
              <ChevronRight className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} aria-hidden />
            </button>
          ) : <span className={CHEVRON_SLOT} aria-hidden />}
          {working && (d ? (
            <Tick done={d.done} total={d.total} state={d.state} label={T.tickLabel(fullLabel)} disabled={busy} onToggle={() => ctx.onTick?.(line, d.state !== 'all')} className={cn(TICK_SLOT, 'md:rounded')} dotClassName="md:size-3" />
          ) : <span className={TICK_SLOT} aria-hidden />)}
          {main}
          {grip}
        </div>
        {below}
      </li>
    )
  }

  // Among rows that carry a tick, a line without one keeps the tick's place, so the names of a group stay in one
  // column; what such a line opens to follows it, so it stays further in than its heading.
  const untickedAmongRows = line.kind === 'source' || line.kind === 'figure' || (line.kind === 'note' && parent?.kind === 'source')
  const tickGap = !!ctx.doneOf && untickedAmongRows ? <span className={TICK_GAP} aria-hidden /> : null
  // The name carries its arrow (and the tick's place) in front of it. What does not fit beside the name goes to a
  // second line, and that line starts under the name, not under the arrow: the label is padded by the arrow's
  // columns and the name's box hangs back over the padding.
  const lead = tickGap ? 'ticks' : 'plain'
  // A line that opens is pressed anywhere: its button is stretched over the whole line (as a row's is), and the other
  // controls on it sit above that. An account and a virtual account open their dialog that way, as a row does; what
  // is under one then opens from the arrow alone, as an itemized row's items do.
  const press = ctx.onOpen?.(line) ?? null
  const chevron = <ChevronRight className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} aria-hidden />
  const head = press ? (
    <span className={cn('flex min-w-0 items-center gap-1.5', LEAD_HANG[lead])}>
      {expandable ? (
        <button
          type="button" aria-label={T.whatIsUnder(line.label)} aria-expanded={open} aria-controls={listId} onClick={() => ctx.onToggle(line)}
          className={cn(ABOVE, '-m-1.5 inline-flex shrink-0 rounded p-1.5 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:-m-3 pointer-coarse:p-3')}
        >
          {chevron}
        </button>
      ) : <span className="w-3.5 shrink-0" aria-hidden />}
      {tickGap}
      <button type="button" aria-label={T.edit(line.label)} onClick={press} {...hold} className={cn(nameLook, STRETCHED)}>{line.label}</button>
    </span>
  ) : expandable ? (
    <button
      type="button" aria-expanded={open} aria-controls={listId} onClick={() => ctx.onToggle(line)} {...hold}
      className={cn('flex min-w-0 items-center gap-1.5', STRETCHED, LEAD_HANG[lead])}
    >
      {chevron}
      {tickGap}
      {name}
    </button>
  ) : (
    <span className={cn('flex min-w-0 items-center gap-1.5', LEAD_HANG[lead])}>
      <span className="w-3.5 shrink-0" aria-hidden />
      {tickGap}
      {name}
    </span>
  )

  return (
    <li {...BLOCK} inert={locked || undefined} className={cn(DRAGGED, locked && LOCKED)}>
      <div {...LINE} {...takesIn(ctx.takesIn?.(line))} className={cn(ROW, pad, 'group/line', group && !nested && hue?.tint, (expandable || press || movable) && 'relative', movable && HOLDABLE, (expandable || press) && !group && 'hover:bg-muted/50', marked && MARKED)} data-line={line.id} data-marked={marked || undefined}>
        <div className={cn(LABEL, LEAD_PAD[lead])}>
          {head}
          {tags}
          <LinkMark line={line} ctx={ctx} className={ABOVE} />
          {line.rule && <RuleMark line={line} ctx={ctx} className={ABOVE} />}
          {line.short != null && line.poolId && ctx.onTopUp && (
            <Button size="xs" variant="outline" className={ABOVE} aria-label={T.topUp(line.label)} onClick={() => ctx.onTopUp!(line.poolId!)}>{T.topUp2}</Button>
          )}
          {tip && <InfoTip help={tip} className={ABOVE} />}
          {canGoal && !line.goals?.length && (
            <button
              type="button" aria-label={T.setAGoalFor(line.label)} title={T.setAGoal} onClick={() => ctx.onGoal!(line)}
              className={cn(ABOVE, 'inline-flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 outline-none hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring group-hover/line:opacity-100 pointer-coarse:size-8 pointer-coarse:opacity-100')}
            >
              <Target className="size-3.5" aria-hidden />
            </button>
          )}
          {ctx.menu && <span className={cn(ABOVE, 'inline-flex empty:hidden')}>{ctx.menu(line)}</span>}
        </div>
        {ctx.withChange && <span className={cn(CHANGE_COL, 'text-muted-foreground', group && 'font-medium')}>{line.change != null ? changeText(line.change, ccy, locale) : ''}</span>}
        {(ctx.onBalance && line.accountId) || (ctx.onCurrentBalance && line.currentAccountIds?.length) ? (
          <button
            // a current account that is counted with the others has no amount of its own to read out
            type="button" aria-label={T.balanceSaid(line.label, line.empty, line.chip, amountText, line.entered)} onClick={() => (line.accountId ? ctx.onBalance!(line.accountId) : ctx.onCurrentBalance!())}
            className={cn(AMOUNT_COL, ABOVE, '-my-1 rounded py-1 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', line.empty && 'text-muted-foreground/40', line.outside && 'text-muted-foreground', line.amount < 0 && 'text-expense', line.entered && 'underline decoration-dotted underline-offset-4')}
          >
            {amountText}
          </button>
        ) : amount}
        {grip}
      </div>
      {/* a loan that is paid off asks once, under its line: off the list from the month after, or kept at nothing owed */}
      {line.paidOff && (
        <div className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 pb-1.5 pr-2 text-xs text-muted-foreground', INDENT[Math.min(level + 1, INDENT.length - 1)])} data-paid-off={line.accountId}>
          <span>{T.paidOffIn(formatMonth(line.paidOff, locale, 'long'))}</span>
          {ctx.onPaidOff && (
            <>
              <Button size="xs" variant="outline" aria-label={T.takeOffSaid(line.label)} onClick={() => ctx.onPaidOff!(line, 'take-off')}>{T.takeOffList}</Button>
              <Button size="xs" variant="ghost" aria-label={T.keepSaid(line.label)} onClick={() => ctx.onPaidOff!(line, 'keep')}>{T.keep}</Button>
            </>
          )}
        </div>
      )}
      {below}
    </li>
  )
}

/**
 * The rule symbol (DESIGN.md §7): how the amount for an account is worked out, on the transfer line and on the account
 * it feeds, and how an adult's pocket money is. An arrow to a line for the rest, the percentage for a share of income,
 * the percentage and a person for a share of the adult's own income, the percentage and a banknote for a share of one
 * income line, the percentage and the arrow for a share of what
 * is left, an equals sign for a fixed amount (faint where there is no rule yet). A button when the
 * rule can be changed from here (it opens the row's dialog), the bare symbol otherwise; its name says the rule in full.
 */
function RuleMark({ line, ctx, className }: { line: Line; ctx: LineContext; className?: string }) {
  const rule = line.rule
  if (!rule) return null
  const said = rule.kind === 'none' ? T.setARuleFor(line.label) : T.ruleFor(line.label, ruleText(rule, ctx.locale))
  const pct = rule.share != null ? <span className="tabular-nums">{formatShare(rule.share, ctx.locale)}</span> : null
  const glyph = rule.kind === 'rest' ? <ArrowDownToLine className="size-3.5" aria-hidden />
    : rule.kind === 'share-of-income' ? pct
    : rule.kind === 'share-of-own-income' ? <>{pct}<UserRound className="size-3" aria-hidden /></>
    : rule.kind === 'share-of-row' ? <>{pct}<Banknote className="size-3" aria-hidden /></>
    : rule.kind === 'share-of-rest' ? <>{pct}<ArrowDownToLine className="size-3" aria-hidden /></>
    : <Equal className="size-3.5" aria-hidden />
  const look = cn(
    'inline-flex h-5 min-w-5 shrink-0 items-center justify-center gap-0.5 rounded px-0.5 text-[11px] text-muted-foreground',
    (rule.kind === 'none' || rule.kind === 'idle') && 'text-muted-foreground/50',
    className,
  )
  if (!ctx.onRule) return <span className={look} title={said} data-rule={rule.kind}>{glyph}<span className="sr-only">{said}</span></span>
  return (
    <button
      type="button" aria-label={said} title={said} data-rule={rule.kind} onClick={() => ctx.onRule!(line)}
      className={cn(look, 'outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-8 pointer-coarse:min-w-8')}
    >
      {glyph}
    </button>
  )
}

/**
 * The link symbol (DESIGN.md §7): two chain rings on a row whose money moves an account of the lower half, and on
 * that account. Pressing it goes to the other end, which is marked for a moment; its name says the other end. A loan
 * or card that no row pays off shows the rings apart and faint, and pressing that adds the row.
 */
function LinkMark({ line, ctx, className }: { line: Line; ctx: LineContext; className?: string }) {
  const link = line.link
  if (!link) return null
  const act = link.open ? ctx.onLinkOpen : link.to.length ? ctx.onLink : undefined
  // an open link that cannot be closed from here has nothing to say
  if (link.open && !act) return null
  const said = link.open ? T.linkAddRow(link.text) : T.linkGoThere(link.text)
  const look = cn('inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded text-muted-foreground', link.open && 'text-muted-foreground/50', className)
  const glyph = link.open ? <Link2Off className="size-3.5" aria-hidden /> : <Link2 className="size-3.5" aria-hidden />
  if (!act) return <span className={look} title={link.text} data-link="linked">{glyph}<span className="sr-only">{link.text}</span></span>
  return (
    <button
      type="button" aria-label={said} title={said} data-link={link.open ? 'open' : 'linked'} onClick={() => act(line)}
      className={cn(look, 'outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-8 pointer-coarse:min-w-8')}
    >
      {glyph}
    </button>
  )
}

/** The small mark on a line a goal watches: the percentage, coloured only when the goal is late or reached. */
function GoalMark({ goal, locale }: { goal: GoalProgress; locale: string }) {
  const pct = formatPercent(goal.progress, locale)
  const late = goal.status === 'late' || goal.status === 'broken'
  return (
    <span className="inline-flex shrink-0 items-center gap-1" title={goal.goal.name}>
      <span className={cn('inline-flex items-center gap-0.5 text-[11px] tabular-nums text-muted-foreground', goal.status === 'reached' && HUES.income.text)}>
        <Target className={cn('size-3', goal.status !== 'reached' && HUES.goal.text)} aria-hidden />
        <span className="sr-only">{T.goal(goal.goal.name)}</span>
        {pct}
      </span>
      {late && <Chip tone="rose">{goal.status === 'broken' ? T.broken : T.late}</Chip>}
    </span>
  )
}

/** Under an opened line: each goal's name, its bar and the sentence that says how far the plan gets. */
function GoalDetail({ goals, line: owner, level, ctx }: { goals: GoalProgress[]; line: Line; level: number; ctx: LineContext }) {
  return (
    <div className={cn('space-y-2 bg-muted/20 py-2 pr-2 text-xs', INDENT[Math.min(level, INDENT.length - 1)])}>
      {goals.map((g) => {
        const line = ctx.goalText(g)
        const pct = Math.round(g.progress * 100)
        return (
          <div key={g.goal.id} className="max-w-md space-y-1 pl-5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium">{g.goal.name}</span>
              <span className="flex items-center gap-2">
                <span className={cn('tabular-nums', g.status === 'reached' && HUES.income.text)}>{formatPercent(g.progress, ctx.locale)}</span>
                {ctx.onGoal && <Button size="xs" variant="ghost" aria-label={T.editGoal(g.goal.name)} onClick={() => ctx.onGoal!(owner, g)}>{txt.common.edit}</Button>}
              </span>
            </div>
            <div role="progressbar" aria-label={g.goal.name} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 w-full overflow-hidden rounded-full bg-goal-tint">
              <div className={cn('h-full rounded-full', HUES.goal.fill, g.status === 'reached' && HUES.income.fill)} style={{ width: `${pct}%` }} />
            </div>
            <p className={cn('text-[11px] leading-[15px]', line.cls)}>{line.text}</p>
          </div>
        )
      })}
    </div>
  )
}
