# Design system

Casa Papel shares its design system with nfl-fantasy (`/Users/erkinpalaz/Projects/nfl-fantasy/web/DESIGN.md`): the same
stack, tokens, type scale, rail, islands and chips, so the two apps read as siblings. This file is the source of truth
for Casa Papel; when a screen needs something not covered here, extend this file in the same commit. Read it before any
UI work. Reference screens: the Grid (dense, a table that scrolls inside its own box) and Household (a reading page of
air islands).

## 1. Scope and tokens

- Stack: React 19, Vite, Tailwind v4, shadcn `base-rhea` on Base UI primitives (`components.json`: base colour `mist`,
  theme lime, icons lucide), Dexie, and dnd-kit for dragging (pinned, and imported by `src/components/reorder/` alone).
  Icons: lucide everywhere, the rail included.
- Font: Roboto Variable for everything (`--font-sans`; `--font-heading` is an alias, not a second face).
- Colour tokens live in `src/index.css`. Two layers:
  - **Neutrals** are nfl-fantasy's mist set (background, card, border, muted, ring) with a lime `--primary` that is
    reserved for **the pressed or active control**: `Button variant="default"`, the open screen's rail tile, the
    selected option of a `ViewToggle`. Nothing else is lime.
  - **Kinds of money** (the Casa Papel layer nfl does not have): one hue per kind, `--income` emerald, `--expense` rose,
    `--transfer` sky, `--worth` violet (balances and net worth), `--pool` teal, `--goal` amber (a fill), `--draw` amber-700
    (money taken back out of savings). The values are Tailwind v4 palette steps written out as oklch (700 in light, 400
    in dark), so both apps use the same greens and reds. Each hue has an opaque `*-tint` (9 %) for total rows and a
    fainter `*-band` (5 %) for category groups on the grid. The class strings live in `src/app/hues.ts` (`HUES`,
    `SECTION_HUE`, the `Hue` shape `text / tint / band / fill / bar`). Use the map, never a raw Tailwind colour for money.
  - **State of an amount this month**: `--todo` rose-500 (nothing done), `--partial` amber-500 (partly), `--done`
    emerald-500 (done), drawn only by `DoneDot`. Kept apart from the money hues.
- Radius `--radius: 0.625rem`. Panels `rounded-lg`, inner tables and cards `rounded-md`, chips `rounded`.
- Light mode everywhere except the navigation (rail and bottom tabs), which carries the `dark` class and is the same dark
  on every screen. Dark tokens exist for every light one and are kept in step; there is no theme toggle.

## 2. Shell and page frame

```
App shell        flex min-h-dvh: AppRail (md+) w-[72px] sticky h-dvh dark | main min-w-0 flex-1 p-4 md:p-6 text-sm > mx-auto max-w-[1800px]
                 phones (< 768 px): no rail; BottomTabs fixed at the bottom, dark, main pb-24
Page header      header flex flex-col gap-y-2 > h1 text-2xl font-semibold leading-8 tracking-tight + p text-xs text-muted-foreground
                 toolbar  flex min-h-[28px] flex-wrap items-center gap-x-2.5 gap-y-1 text-xs:
                          the screen's controls · at ml-auto: the page's quiet tools (xs ghost) · Undo Redo (icon-xs ghost) · the sync cloud
                          notes (an alert, a warning) are lines of their own under the row, mt-1 space-y-1
Grid frame       the table in its own scroll box: relative isolate max-h-[calc(100dvh-var(--page-chrome))] overflow-auto rounded-lg border bg-card
Reading page     mx-auto max-w-3xl space-y-4 text-xs of air islands (Household, Data, Guide)
Statement frame  full width, space-y-4: the progress line, then dense islands, one per half and "Per person" last; a
                 half's body is grid grid-cols-1 lg:grid-cols-2 lg:divide-x (max-lg:divide-y): two sides, each a flex
                 column whose total sits at mt-auto, so from 1024 px both totals share a line; below it the sides stack
                 and each keeps its own total. Rows are text-sm and min-h-11 on phones, md:text-xs and md:min-h-7
Payments frame   full width, space-y-4 under the sticky header: grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_22rem],
                 the list at the left and the totals at the right; below 1024 px the totals stand above the list (§12)
```

- **Rail** (`src/components/AppRail.tsx`, after FantasyPros' and nfl's): a `<nav aria-label="Screens">`, 72 px, one
  column: the household's monogram (two letters in a 40 px circle with a lime ring; `demo` chip under it in the sandbox;
  its accessible name is always `Casa Papel`, the household's name is only its tooltip, so no screen's name can hide in
  it and `getByRole('link', { name: 'Household' })` stays unambiguous), then one tile per screen: a 40 × 30 `rounded-lg` tile holding a 20 px lucide icon over a `text-[10px] font-semibold`
  label. The open screen's tile is `bg-primary text-primary-foreground` with `aria-current="page"`; the others are
  `text-white/70`, hover `bg-white/10`. Items are real links (`?screen=…`, every other parameter kept, so `?demo=1`
  survives); a plain click opens in place, Cmd-click opens a tab. The rail's order is `RAIL`: Statement, Grid, Payments
  (§12; only while the household's switch is on, `railFor`), Trends (§11), then
  **Settings**, a group after nfl-fantasy's Research: a `<button aria-expanded aria-controls="rail-settings">` tile with a
  caret in its label, and when unfolded a `role="group"` block on `bg-white/5` holding its pages Household, Data and Guide
  as ordinary links with smaller 32 × 26 tiles. A click on it folded unfolds it and opens the group's page open last
  (`casa.settings.page`, Household at first); a click on it unfolded only folds it (`casa.settings.open`, unfolded until
  someone folds it). Folded while one of its pages is open, the Settings tile wears the lime and `aria-current`.
- **Bottom tabs** (`src/components/BottomTabs.tsx`): the rail's tiles (Statement, Grid, Trends, Settings, and Payments
  as the third of five while its switch is on; five still fit 320 px) as a bar along
  the bottom edge, 56 px tall plus the safe-area inset, `md:hidden`. The Settings tab opens the group's page open last;
  on phones the group's pages switch through `GroupTabs` (`src/components/GroupTabs.tsx`), a `TabBar` named
  `Settings pages` on a hairline right under the page header of Household, Data and Guide, `md:hidden`.
- **Screen state** (`src/app/screens.ts`): `?screen=` wins, then the screen open last (`casa.screen`), then the
  Statement, the first screen on every device (a remembered or bookmarked screen that no longer exists, the Month view
  or Moves, opens it too). The Statement is where a month is read and worked and a household is set up; the Grid is the
  planning view for the months ahead. `rememberScreen` writes both; the address bar follows through
  `history.replaceState`, so Back never walks through screen changes. Data and the Guide are never remembered as the
  screen to land on: they are utilities, so a fresh visit opens the household (or the welcome screen when there is
  none); the Guide also opens without a household.
- **Page header** (`src/components/PageHeader.tsx`): every screen opens with it. The H1 is the screen's name (the rail's
  label); the subline names the frame of reference (`The Demo Household · Sep 2026 – Nov 2027`; on the Statement the household's name alone, the month
  stands in the toolbar). **The toolbar is ordered by what a control is about.** At the left the screen's own controls
  (`children`: the month and what belongs to it, Balances…, Add <year>). At the right end (`ml-auto`, one group that
  wraps under the controls when the window is narrow) first how the page is shown (`tools`: Suggestions, Expand all,
  Collapse all, the legend, all `xs ghost`, so they stand back behind the screen's controls; a pressed one keeps the
  lime), then the app's own: Undo and Redo (6 px after the tools) and the sync cloud, last on every screen. Errors
  and warnings are `notes`, lines of their own under the row: destructive for an action that failed,
  `text-amber-700` for a warning the engine raises.
  **On a long page the toolbar stays in view** (`sticky`, the Statement), and with it what the screen puts right
  above it (`above`: the Statement's strip of months, §7, 8 px over the row): from `md` up they are one bar that
  sticks to the top of the window, so the months, the month on screen and its controls are always there; the H1 and
  its subline scroll away. The bar is on the page's ground from the rail to the window's edge (`bg-background`,
  `-mx-6 px-6 py-2`, `z-30`), and a hairline under it (`shadow-[0_1px_0_var(--color-border)]`) shows only while it
  is stuck (`data-stuck`, from a mark just above it that an `IntersectionObserver` watches). The header makes no box
  then (`md:contents`), so the bar sticks for the length of the page. On a wide window the bar is the strip and one
  line (about 110 px); under about 1150 px of page the right-hand group wraps onto a second line. A line the page
  goes to stops below the bar, and so does a control that takes the focus (`scroll-padding-top: 9.5rem` in
  `index.css`, the two-line bar). On a phone nothing sticks: the right-hand group takes a line of its own
  (`max-md:w-full`), the page's tools from the left and Undo, Redo and the cloud at the right (`ml-auto`).
  While a household is being set up the setup guide holds the top of the window, and the bar is not sticky.
- **Welcome** (`src/features/home/HomeScreen.tsx`): the one screen without a toolbar (its header carries a `role="status"`
  line for the account dialog's outcome and a `role="alert"` line for an import that failed). One air island "Welcome to
  Casa Papel" lists the ways in as rows: a `sm` button (lime on the recommended path only, `outline` otherwise) and one
  muted sentence each; quiet `xs ghost` links beneath (the demo sandbox, Import a file). Signed out it offers Start on this
  device, Sign in, I have an invite; without sync only the first; in the sandbox it leads with Load the demo household; signed
  in with no household it skips straight to the first setup screen with a "Signed in as …" line and no chooser; a locked or
  undecided cloud copy offers Open Data instead. The right end of its header holds the language choice (§13) in every
  one of these states, so the first screen can be read before anything is chosen.
- **The first setup screen** (`src/features/setup/SetupStart.tsx`, its checks in `start.ts`): one air island "Set up your
  household", a single screen with no steps. It asks only what the Statement needs before it can open: "Household
  name", "Currency", "Number and date format", "First month" (with the sentence that currency and first month cannot be
  changed afterwards), then "People & things": the adults as name fields (`Adult 1 name`; blank names are skipped, no
  named adult gives "Me") and one line per child, pet, vehicle, home, company or other (a kind select, a name, a bin),
  added with `sm outline` `Add <kind>` buttons, each line with the first sentence of its kind's help. Nothing about
  accounts, rules or how money is shared: those are added where they show. A name used twice is refused in an alert
  under the list, because rows are named after their person or thing. The foot says in one muted sentence what will
  be made ("Makes Sam, Alex, Robin and the usual expense categories. Nothing else yet.") beside the lime "Open the
  Statement"; the title row carries "Back to start" while the chooser exists. The household then opens on the
  Statement, on its first month, with the guided setup (§7).
- **Guide** (`src/features/guide/GuideScreen.tsx`, words in `src/app/guide.ts`, no React there so a translation can
  follow): a reading page that opens without a household. Its header's toolbar holds one control, a `type="search"`
  Input "Search the guide" (`h-7 w-64`, full width under 768 px, Escape clears) and, while searching, a `role="status"`
  line (`4 topics match "virtual"`, `1 topic matches "lisbon"`, `Nothing matches "xyz". Try another word.`). The body is the
  reading frame: the lead island "What Casa Papel is" (three paragraphs, `xs` "Try the demo" hidden in the sandbox,
  ghost "Open on GitHub"), a "Topics" island whose `<nav aria-label="Topics">` is a two-column grid of links to
  `#guide-<key>` (title over summary), then one air island per topic (`id="guide-<key>"`, the title as the heading, the
  summary as the description): one to three paragraphs, an `<ol>` of steps naming the controls in quotes, the model's
  own option texts as a `<dl>` where the topic explains a choice (account types, goal kinds, people & things kinds, the
  four rules, the sharing choices), "Related tips" as a `<dl>` straight from `HELP`, and a footer with
  `Open <screen>` (`xs outline`, `useScreen().go`) and `Topics` (`xs ghost`, `#guide-topics`). A search matches every
  typed word somewhere in those texts, hides the lead and the contents, and wraps the words in `<mark>` on
  `bg-primary/30`. The hits come first as a results list (`<nav aria-label="Results">`, a bordered `divide-y` list of
  links to `#guide-<key>`: the title with the hit count at the right in muted tabular figures, under it one gray line
  around the first hit cut at word boundaries with "…"), best first (a hit in the title, then the most hits, ties in
  guide order), with the matching islands beneath in the same order. `screenHref` keeps the hash, so `#guide-marks` from the legend lands on its topic; leaving the Guide
  drops a `#guide-…` hash. Every `HELP` key is quoted by at least one topic (`tests/app/guide.test.ts`).
- Nothing floats over the content except popovers, menus and dialogs (`z-50`); the rail and tabs are `z-40`.

## 3. Island (the panel)

`src/components/ui/island.tsx`. Every panel is an Island: a bordered card on the card ground, **no shadow and no
coloured bar**. Do not use shadcn `Card` for panels. Two heads:

```
dense    section min-h-0 flex flex-col rounded-lg border bg-card
         h3  px-2 pt-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground   (right slot at ml-auto)
         p   px-2 pt-1 text-[11px] leading-[15px] text-muted-foreground                           (description)
         body min-h-0 flex-1 overflow-y-auto px-2 pb-2 pt-1
air      h3  flex items-end gap-4 border-b px-4 pt-2 text-sm font-medium leading-5                (a hairline edge to edge)
         p   px-4 pt-3 text-xs text-muted-foreground                                               (description)
         body px-4 pb-4 pt-3
```

- `tone={HUES.x}` colours the title in a kind-of-money hue: Income / Expenses / Transfers lists, Accounts (worth), Virtual
  accounts (pool), Schedules and Transfers to make (transfer), Payments due (expense). Mixed panels stay ink. Goals keep
  an ink title; their gold lives in the bars.
- `description` is the one sentence that explains the panel (Casa Papel explains every option inline). `right` holds a
  count or a small control, `toolbar` a non-scrolling filter row, `tabs` a `TabBar` in place of the title, `onFold` a
  caret that minimizes the island.
- Dense islands for the Statement and small stat panels; air islands for reading pages (Household, Data, the Guide,
  the first setup screen). Titles are sentence case with facts after a middle dot.

## 4. Typography

| Class | Use |
|---|---|
| `text-2xl font-semibold leading-8 tracking-tight` | the page header's H1 only |
| `text-sm font-medium leading-5` | air island titles, the month in the toolbar, one emphasised value |
| `text-sm` | the Statement's rows on a phone (14 px, the one place desktop density does not apply) |
| `text-xs` | body text inside every panel, table and toolbar on desktop; the grid |
| `text-[11px] leading-[15px]` | the muted meta line under a title or row |
| `text-[10px]` | chips, small-caps island titles, the Σ line under a row name, rail labels |

Weights: `font-medium` for names, `font-semibold` for headers and section titles, `font-bold` nowhere. Numbers are
right-aligned and `tabular-nums`; money keeps its cents; missing renders `—` or a muted `·` in an empty grid cell.
Truncation idiom: a `min-w-0` parent, `truncate` on the name, `shrink-0` on siblings.

## 5. Colour semantics

- **Kinds of money** (tokens, §1): section titles and total-row labels in the hue; total rows on their `tint`; spending
  amounts in the expense hue when "show expenses as negative" is on; money taken back out of savings in `--draw`. Numbers
  otherwise stay ink, so the grid never becomes a heat map. A balance below zero (an overdrawn virtual account, savings in the
  red, negative net worth) is in the expense hue whatever the negatives setting: it is a warning, not spending.
- **Certainty**: an estimate sits on a light yellow shade (`--estimate`, yellow-200, `bg-estimate`; `ESTIMATE_SHADE`
  and `statusClass.projected` in `src/app/display.ts`), on every screen: the amount in a rounded pill of the shade,
  upright, in ink. On the Statement a category's subtotal is shaded while a line under it still is. The shade means an
  estimate and nothing else; certain and done are plain, and done has the dot. (Until November 2026 an estimate was
  italic with a dashed underline in the Grid; the Statement's trial settled it.) Every row is certain unless it is
  tagged as an estimate (schema 24: `Row.defaultStatus` defaults to certain; a category's estimate row is the
  exception by what it is). A household from before had its rows that were estimates by the old default made certain
  from the current month on, once (`planCertainRows`, marked by `Household.certainByDefault`). A schedule keeps its
  own certainty (`RecurringItem.status`, read with `?? row.defaultStatus`): a changed "How sure" on a scheduled item
  is a change like its amount, with `Only this month` / `This and following months`. A tick keeps what the item was
  (`CellItem.was`, `withStatus` in `src/model/certainty.ts`): taking it off gives it back, and the months that carry
  a ticked amount on stay as sure as it was.
- **Done**: one mark only, the `DoneDot` (8 px): a green disc for done in any month; in the current month also a
  red ring for nothing done and an amber half disc for partly done.
- **Chips** (`src/components/ui/chip.tsx`, `rounded px-1.5 leading-4 text-[10px] font-medium`): zinc a neutral fact or
  idle (`past`, `automatic`, an account or entity type, `ECB`, `carried`), emerald done or good (`paid`), amber a warning
  or an estimate (`due`, `demo`, `forecast`, storage may be evicted), rose missing or late (`missing`), sky information
  or something of yours (`manual` rate), violet a second party. An `outline` variant exists for a
  blocker. Chip copy is lowercase.
- **Lime** (`--primary`): the pressed control only (§1). Never a status.
- **Months that are over** (every month before the current calendar month, `isPastMonth` in `src/model/month.ts`):
  in the Grid the column's cells on `bg-muted/60` and the month's button named `<Mon YYYY>, past`; on the Statement a
  zinc `past` chip in the subline, with the title `This month is over. It can still be changed.` Nothing is locked: a
  month that is over takes every change a later one takes, and it counts as done only where it is ticked.
- **Adjusted balances** (a real balance entered): a dotted underline on the amount. On the Statement the line also
  says how far it is from the plan in muted `text-[11px]` after the name: `entered, +€270.84 against the plan`.
- Never `text-red-600` or `text-green-700`; use the tokens or the chip tones above.

## 6. The grid

`src/features/grid/GridScreen.tsx`. A plain `<table class="border-separate border-spacing-0 text-xs">` in a scroll box of
its own (§2), so its first row (`sticky top-0`) and its label column (`sticky left-0`) stay put while the rest scrolls;
sticky cells paint `bg-card` (or their tint) because they slide over content. The corner cell is `z-30`, the month
headers `z-20`, the label cells `z-10`, and the box is `isolate` so none of them can rise above a dialog or the rail.

- Label column `min-w-[200px]`: the row's name in `text-xs font-medium`, under it the Σ line (`text-[10px]`: the all-time
  total and the share of income), the row menu (`…`) at the right, revealed on hover of the `group` row, and the
  row's grip at the left, revealed the same way (the cell is `md:pl-4` for it). A row is dragged among the rows of its
  section as on the Statement (§7, "Putting lines in order"); a category's label row takes a row in at its head.
- Month columns `min-w-24`; today's header on `bg-muted` with the month in `font-semibold`; cells `px-1.5 py-0.5` (about
  22 px rows), amounts right-aligned, the done dot in the top-right corner. An empty cell shows a faint `·`.
- The Grid is the planning view, so its columns start at the current month (the plan's first or last month when today
  lies outside the plan). The months before it are one press away: `Earlier months (n)` in the toolbar, an `xs` toggle
  with `aria-pressed` (`outline` at rest, `default`, the lime, while pressed, §1), shown only when there are earlier
  months and kept per device (`grid.earlier`). Hiding columns hides nothing from the sums: the engine counts every
  month, and the Σ line stays the all-time total.
- A month header is a menu button: the month's totals, then `Open in the Statement` (the Statement opens on that month,
  which becomes the month being worked on: `keepMonth` in `src/app/screens.ts`, §7), then `Balances for <Mon YYYY>…` (the month's balances
  dialog, §8).
- A cell in another currency is two lines: the typed amount over a `text-[10px] leading-3` muted `≈ €3,120` in the household
  currency at that month's rate (the cell button becomes `flex-col items-end`; the certainty styling stays on the amount
  line; the `aria-label` says `, about €3,120`). Where the whole amount was recorded as converted (rule X10) the line
  reads `= €3,000` and the `aria-label` `, recorded as €3,000`: what it came to, not what it is about. The label keeps
  the currency code, a follower's too. A foreign account's
  balance row has a muted `in EUR` sub-row like `Deposited`; the Statement counts the account in the household currency.
- An income cell with deductions shows `net €2,775` as its second line in place of the `≈` line (`aria-label` `, net
  €2,775`). A deduction row's label carries the muted tag `out of <income>` with an (i); a follower that takes a share
  reads `= 25% of <row>`. The cell editor of such an income lists the deductions in a `rounded-md border` block
  (`data-testid="deductions"`, each `−€…`, then a Net line) above the error line.
- "Add row" at a section's foot is inline (`src/features/grid/AddRowInline.tsx`): a name and, when the section has any,
  a category. Under Transfers it also asks what the row does (moves money between your accounts, goes into a savings
  account, deposits into an investment account, fills a virtual account that lost its row, pocket money for an adult, pays
  off a card whose purchases are expense rows), with a second select for the target and one muted sentence under the controls for the chosen kind. A choice without a
  possible target is left out (a second "to savings" under the savings plug, a row that fills a virtual account when each already has one).
  A row that names an account never dead-ends on a missing one: the target select ends with the way to make it
  (`New savings account…`, `New investment account…`, `New loan…`, `New credit card…`, `New installment plan…`, `New virtual account…`), which
  is the only entry while nothing fits. With it chosen the sentence says what Add does (`Add opens the form of the
  new loan. Saving it makes the loan and this row together.`), Add opens the account dialog with the type fixed, and
  saving makes the account and the row in one step (one Undo). `New installment plan…` opens the installments dialog
  (§8) instead, which asks what the plan is for, so the row form shows no name field while it is chosen. A row that names an account or a virtual account may
  be left without a name: the field's placeholder shows what it will be called (`To Savings`, `Car loan – Payment`,
  `Named after the loan`). Only pocket money without an adult still says what to add first, with Add disabled.
  Under Expenses the same select offers "A normal expense" or
  "Pays off a loan or card" with every loan and card as targets (the account's type picks the row kind; the two
  kinds are read alike, `isPayOffRow` in `src/model/cards.ts`). No payment stands under Transfers. The store checks the same rules (`addRowOfKind`,
  `rowTargets`); a choice the lists no longer offer falls back to the first one, and Cancel forgets the choice.
  On the Statement the foot of the second group of Money out, `From what is left`, uses the same
  form with `place="set-aside"`: the question comes
  first as a visible label, `What is it for?`, then `Which one`, then the name. Its choices are the places the rest
  of the month is shared out to, in this order: goes into a savings account, deposits into an investment account,
  fills a virtual account (offered once a savings account can hold one; `New virtual account…` opens the virtual
  account's own form, which names its row), pocket money, and last the plain move between accounts. The move names
  the account that receives the money: its list holds every account with a balance of its own (savings,
  investments, cash, other assets). The list starts with `No account: the money leaves the plan`, which is what the
  form starts on; while that is picked the sentence under the form says what follows (net worth falls by it), and
  the row needs a name of its own. A payment to a
  loan or a card is not among them: it has to be made, so it is added with the expenses. The Statement's expense
  places (the foot of Expenses, and inside a category: the car loan under Transport) offer `Pays off a loan or card`
  for every loan and card, and the line stays where it was added. Only the payment to a card whose purchases are
  expense rows shows elsewhere, and the form says so in place of the usual sentence: `It will show under "Moved
  elsewhere": what was bought with this card is under Expenses already, so the payment only moves money to the
  card.` A new row is never left to be searched
  for: once its dialog closes, the page shows its line and marks it for two seconds (the mark of the link symbol),
  scrolling only when the line is out of view.
- Section header rows: the chevron and the title in `text-xs font-semibold` in the section's hue; no bar, no fill.
- Categories (`groupRowsByCategory`): inside a section rows sort by category, then by their own order; rows without
  one come last. When the section has categories, each group opens with a label row (`text-[10px] font-semibold
  uppercase tracking-wider text-muted-foreground`, `No category` for the rest) and every other named group sits on the
  section hue's `band` (a 5 % mix, opaque, so sticky label cells can carry it too); the uncategorised group never does.
  The grey of a month that is over stays a translucent overlay on the cells, so it reads over a band.
- Total rows (`derivedRow` with `band`): the label in the hue on the hue's `tint`, `font-medium`; detail lines under an
  investment account (`Deposited`, `Return`) indented and `text-[11px]` muted.
- Balances open with what stays in the main account (rule B9): one row named like the Statement's line (the main
  account's name, else `Main account`), shown once such an account exists or money stays in it, so the rows under
  Balances add up to `Net worth`. It is worked out; a click on a month opens `CurrentBalanceDialog` (§8), and a month
  whose real balance was typed is underlined like the other entered balances. An other current account has a row of
  its own among the other balances, like cash.
- Keyboard: arrows move between cells (`data-cell="row,col"`), Enter or Space opens the editor.

## 7. Rows, lists, tables and tiles

- **List rows inside an island**: `divide-y divide-border/60`, `py-1` to `py-1.5`, a chip for the type, the name in
  `font-medium`, muted facts after it, actions as `xs` buttons at `ml-auto`. No outer border around a list that is the
  island's whole body.
- **Tables** (Schedules, Per person, rates): `w-full`, header cells `px-1.5 py-1 font-semibold text-muted-foreground`,
  body cells `px-1.5 py-0.5`, rows separated by `divide-border/60`; a table that is not the island's whole body sits in
  `rounded-md border`. No zebra striping.
- **Stat tiles** (`src/components/ui/stat-tile.tsx`): a small-caps label (in a kind-of-money hue when the number is one)
  over `text-sm font-semibold tabular-nums`, in `rounded-md border` boxes laid out `grid grid-cols-2 gap-2 sm:grid-cols-5`.
  No screen uses them at the moment; like the other unused primitives under `src/components/ui/` the component stays.
- **Progress bars** (goals): `h-2 rounded-full bg-goal-tint` with a `bg-goal` fill, `bg-income` once reached.
- **Statement lines** (`src/features/statement/`, figures from `buildStatement` in `src/engine/statement.ts`): the
  Statement is one month in accounting form, two halves that each balance. "The month": Money in beside Money out,
  closed by the rest (to savings) or the leftover; a month that overruns shows a line tagged `to cover the month` under "From accounts" on the left.
  "At the end of the month": Assets beside Debts and net worth, closed by Free (net worth is one figure in the whole
  app: tracked accounts and what stays in the main account, minus debts; `engine.netWorth`), with a muted `change` column before
  the balance on both sides (`+€460.00`, a `·` for none) and the day as the balance column's head. A side opens with
  its name in small caps and closes with its total in `font-semibold` over a hairline. Lines are `min-h-11 text-sm`
  on phones and `md:min-h-7 md:text-xs`, separated by `divide-border/60`, amounts in a fixed right-aligned column:
  a **group** (Income, From accounts, Expenses, From what is left, Savings accounts, Investment accounts, Other assets, Debts, Net worth) is a heading in its hue
  on the hue's `tint` that folds away with everything under it (its lines and what adds to them), its total staying on
  the heading; a **category**, an account that holds virtual accounts and an itemized row open as an
  accordion (a chevron button with `aria-expanded`, each level 20 px further in, items on `bg-muted/20` with the
  `Repeat` icon when scheduled); a category's amount is the sum of its rows. A group or a category is
  pressed anywhere on its line: its button (the chevron and the name) is stretched over the whole line, which turns
  `bg-muted/50` under the pointer (a group keeps its tint), and the line's other controls (the rule symbol, `Top up…`, the (i), the goal
  target, the `…`, the balance) sit above it. **An account, a card, a loan and a virtual account open their dialog
  when their line is pressed, as a row opens its own** (`onOpen` in `LineContext`, `lineOpen` in the screen: the
  dialog the `…` calls `Edit…`). The line's button is then the name (`Edit <name>`), stretched over the line the same
  way, and what is under such a line (its virtual accounts, a goal's bar, the lines that explain the main account)
  opens from the arrow alone, a button of its own above the line's button (`What is under <name>`, 26 px, 38 px for a
  finger), as an itemized row's items do. The amount stays the month's balances. A group's chevron stands in the column of its categories' chevrons, so
  the names stay in one column and no line moves; every group is open until it is folded, and which ones are folded
  is kept on the device, per household (`statement.folded.<household>`, a preference, never household data). What
  looks for a line inside a folded group opens it: a link symbol, a row that was just added, and the guided setup
  when it comes to the group's step. **Assets stand under a heading per kind of account** (`accountGroup` in
  `src/model/accountGroup.ts`): the main account's one calculated line first, then `Savings accounts`,
  `Investment accounts` and `Other assets` in the `worth` hue, each with the sum and the change of its accounts and
  only while it has one; the accounts keep their columns under it. Cash and the other current accounts (a joint
  account, a partner's own, one in another currency) are other assets: money held, with a balance of its own, never
  part of the main account; an other current account carries a muted `current account` after its name. The first
  line carries a muted `main account` after its name, unless the name says it already (`Main account`), so every
  line of the side says what kind it is. Tags follow the name and wrap under it
  when there is no room: a zinc chip with the currency code and the original amount in muted `text-[11px]` for a
  line in another currency (the amount column is always the household currency), a rose `no rate` chip, `net €…`
  on an income with deductions, and a zinc chip for what the line is (`automatic`, `calculated`,
  `paid off` on a payment to
  a loan or a card that owes less than the payment or nothing, followed by what was planned as a muted `€250.00 planned`; the
  amount column shows what counts). Virtual accounts sit by name
  under the savings account that holds them, with `Not set aside` for the rest of it; the right side sums them in
  one `Set aside` line. Below zero, `Not set aside` says why beside its red figure, in the muted note every line
  has: `more is set aside than the account holds`. **An account left out of net worth** (`isOutsideNetWorth`:
  money that is a person's own, like saved pocket money) keeps its line where its kind stands, never under a heading
  of its own: after its name a 12 px muted `CircleSlash` (`data-outside`, named `Not in net worth`, with a title that
  says no total counts it), its balance in `text-muted-foreground` as a figure in no sum is, the line a `memo` so
  that the heading above it, the side's total, `Net worth` and `Set aside` all pass it by. It still takes its real
  balances, a goal, its menu and its dialog. It carries a rule symbol only when a row of its own fills it. A pocket
  money row that lands in it is linked to it like any row that fills an account (`Lands in <account>`, and
  `Filled by <row>` on the account). The Grid says ` · not in net worth` after the name of its balance row. A line a goal watches carries the goal mark: a 12 px `Target` icon in the goal hue and the
  percentage in muted `text-[11px]`, the income hue once reached, a rose `late` chip when late; opening the line
  shows the goal's name, its bar and the sentence that says how far the plan gets (`goalStatusLine`), with `Edit`
  beside the name; there is no list of all goals.
  **The strip of months** (`src/features/statement/MonthStrip.tsx`, its figures in `stripMonths.ts`) is the first
  thing on the page, between the screen's name and the toolbar, and it stays in view with the toolbar (§2). It is
  the one place where the Statement's month is changed: the month's name under it has no arrows. A `nav` "Months"
  with one chip per month of the plan: a `rounded-md border px-2 py-1` button, `min-w-[5.5rem]`, from `md` a twelfth
  of the strip, so that twelve are in view (on a phone about three and a half, the cut one saying there is more).
  A chip is its month in three lines: the month (`Nov 2026`, `text-xs font-medium`), then two `text-[11px]
  tabular-nums` lines without cents and without the currency: income + from accounts, and expenses + what is left.
  Each figure is in the hue its group has on the page (`income`, `worth`, `expense`, `transfer`) with a muted plus
  between them; a figure that is nothing is left out, and a line of nothing is a faint `·`. The two lines are the
  page's "Total in" and "Total out", read from `buildStatement` itself (`stripFigures`), so a chip never says
  something else than its month's page; what was moved elsewhere counts with what is left. A month that is over is
  on `bg-muted/60` with its name muted; the current month's name is `font-semibold` and a `text-[10px]` `now` stands
  at the chip's right; the month on screen is the pressed chip, in the lime, and gives up the hues for the lime's own
  foreground (its colours are the page under it). The strip opens with the chip three months before the current one
  at its left edge (three past months, the current one and eight to come), scrolls sideways without a scrollbar and
  comes to rest on a chip's start (`snap-x`), and brings the pressed chip into view when the month is changed by
  other means. It is one stop for the Tab key: Left, Right, Home and End move along the chips. A chip is named in
  words (`November 2026, now: income €7,405, from accounts €660, expenses €3,896, from what is left €4,169`), carries
  `aria-pressed`, and the current month `aria-current="date"`. After the last month stands `Add <year>`, a chip
  with a dashed border and muted `text-xs font-medium` (not a month: outside the arrow keys' walk, the next stop for
  the Tab key); it grows the plan by a calendar year and leaves the month on screen, and it comes into view with the plan's last
  month (the strip scrolls to its end when that month is pressed). An (i) (`statement.months`)
  ends the row. Not shown while a household is being set up (the month keeps the `MonthPicker`'s arrows there), and
  not in the Grid, whose columns are the months already.
  **One month for the Statement and Payments**: the month picked on either (or handed over by the Grid's `Open in the
  Statement` or a line's day) is the month being worked on (`keepMonth` / `keptMonth` in `src/app/screens.ts`), and
  the other opens on it, so switching screens never jumps back to today. It is kept for the page's life only: a reload
  or a fresh visit opens on the current month. A kept month outside the plan gives way to the nearest one.
  **The line under the strip** is the toolbar (§2), and reads as the caption of the pressed month. At the left, what
  is the month's: its name (`h2 text-sm font-semibold`), the zinc `past` chip when it is over, the **progress**
  (`monthProgress` and `progressText` in `src/features/statement/progress.ts`: a muted `role="status"` text with an
  (i), `7 of 21 done · €… still to pay · €… to come in`, then `All 21 done`; a month with nothing in it shows
  none), `Balances…` (`xs outline`, the only button with a border in the bar: the month's balances dialog, §8,
  beside the count it can change; left out while the "Setting up" guide shows) and the rate chips. At the right,
  how the page is shown, as `xs ghost` buttons: the `Suggestions` toggle (lime while on) with its (i), `Expand all`
  / `Collapse all` (every group and category at once; not "Open" and "Close", which would read as the month's) and
  the `MarksLegend`; then Undo, Redo and the sync cloud. The bar has no lime action: no action of a month is more
  final than another. The month is worked in its upper half: a row and each of its items
  carry the `Tick` before the name (44 px on phones, 24 px with a 12 px dot from 768 px), and the rest of the line is
  a button named `<line>: <amount>` (`, an estimate` when shaded) that opens the row's one dialog, the cell editor
  (§8), for that row and month. For a payment to a loan that counts for less than was planned, the dialog starts
  from the planned amount and says why in a muted note under its header (`text-xs`, `bg-muted`, `rounded-md`):
  `€250.00 is planned. €100.00 was still owed on "Car loan", so €100.00 counts this month.`, and once nothing is
  owed `"Car loan" is paid off: nothing counts this month.`, each followed by `What is planned stays as it is, and
  counts again if a real balance raises what is owed.` The list of schedules shows a zinc `paid off` chip, without a
  tick box, where such a month would say `due`. An itemized row's chevron is a button of its own, `Items of <row>`. An automatic row
  has the tick (it marks the money as moved) and, when a rule works it out, the same button; any other automatic row
  has none. A different amount than planned is typed in the cell
  editor ("Only this month", "Done"); there is no quick sheet for it.
  **Per person** (`src/features/statement/PerPerson.tsx`) closes the page when the household has two or more adults:
  a dense island with an (i), as wide as a half's left side from 1024 px (`lg:w-1/2`, so a label is never a screen
  away from its amounts) and full width below, a column per adult (the names as small-caps column heads in the amount
  column's width)
  and the rows Income, Own spending, Pocket money and, in `font-semibold` over a full hairline, Leaves for the
  household (signed, the expense hue below zero). **Once somebody pays something in the month** ("Paid by", rule W2)
  two more rows follow: `Pays` in normal weight and `Left after paying` in `font-semibold` over a full hairline
  (signed, the expense hue below zero); while nobody is named for anything they are left out, so the card reads as
  it always did. There is no column for the household and nothing that compares the adults. Rows keep the Statement's heights; more adults than fit scroll
  sideways inside the island.
  **Money in from your own accounts is one section, `From accounts`**, so that Money in reads as Income plus From
  accounts. It is always shown (a faint `·` while empty), has an (i), and holds three kinds of line that each say
  which they are. **Every line there leads with the account the money came out of**, `From <account>`, so no line
  leaves open where its money came from. An account's own name says enough and nothing follows it (it was followed
  by `savings account`, `investment account` or `other asset`, which only repeated what the Assets side's headings
  say). The kind is said in muted `text-[11px]` only where the name alone does not tell: `virtual account` after a
  virtual account's name, and `main account` after `From the account`. What expenses took straight out of an
  account or a virtual account ("Comes out of") is worked out, one line per account in the accounts' own order and
  then one per virtual account: such a line carries the `calculated` chip and names the expenses it
  paid for in muted `text-[11px]` (`for Weekend trip, Flights`, cut with an ellipsis, the full list in the title),
  and it opens to those expenses. What is taken by hand is a row like any other, with its tick and no chip; it too
  is shown under its account's name, with the row's own name after it in muted text when that says something else
  (`From Savings · savings account · Car repair`), and its controls are named with both (`From Savings, Car
  repair: €400.00`). `Add row` at the section's foot offers only the two kinds that take money out of an account. In a month that overruns, the line that fills the gap carries
  the chip `to cover the month`. The chip sits on the lines, never on the heading. A line without a tick among rows
  that have one (a calculated line here, `Kept in account` or `Leftover` under Set aside) keeps the tick's place
  empty while the month is open, so the names of a group stay in one column. The Grid keeps its own row `of
  which paid from accounts` under the expenses.
  **A virtual account that is short.** A virtual account never shows less than zero. In a month that takes more out of it
  than it holds, its line in the lower half carries a rose `short €2,730.00` chip and an `xs outline` button `Top
  up…` (named `Top up <virtual account>`), and its calculated line under "From accounts" says `€2,730.00 more
  than it held, taken from <savings account>` in muted `text-[11px]` with the same button. When a virtual account
  becomes short while its month is on screen, the top-up dialog opens by itself; one that was short already only
  shows the chip. The Grid shows the balance at zero in the expense hue with the reason in the
  title. A row whose month is a single labelled item that no schedule posted (a top-up, a one-off purchase)
  shows the label after its name in muted `text-[11px]`.
  **The rule symbol.** A transfer that feeds a savings account, an investment account or a virtual account, and that
  account in the lower half, say how the amount is worked out with one small symbol after the name, never a word
  tag: `ArrowDownToLine` (14 px) for the rest, the percentage in `text-[11px] tabular-nums` for a share of income
  (`10%`), the percentage followed by a 12 px `Banknote` for a share of one income line (its name says which:
  `100% of Robin – Child benefit`), the percentage followed by a 12 px `ArrowDownToLine` for a share of what is left (`20% ↓`), `Equal` for
  a fixed amount, the same sign at half strength for an account no row feeds yet. Muted, 20 px high, 32 px where
  the pointer is a finger; a button named `Rule for <line>: <rule>` (`Set a rule for <account>` when there is none).
  **A row has one dialog**: the name, the amount and the
  symbol of a row line all open the cell editor, which starts with "How the amount is set" for a row that can carry
  a rule (§8). The symbol stays a button of its own above the line's stretched button only so that it says the rule
  when pointed at or read out. On an account or a virtual account the symbol opens the dialog of the row that fills
  it; while no row does, it opens the short rule dialog, which adds the row. An account fed by several rows shows no
  symbol of its own. An adult's pocket money line carries the same symbol and opens the same dialog: it takes every
  rule but the rest, and one of its own, a share of that adult's own income, shown as the percentage followed by a
  12 px `UserRound` (`10% 👤`). The Grid names
  the same rule after the row's name the way a follower names its row (`= 10% of income`, `= the rest`) and offers
  `Rule…` in the row menu, which opens the same dialog in the current month (a worked-out cell is not a button there).
  **Money out reads in the order a month is decided: what it costs, then what happens with the rest.** `Expenses`
  is everything that has to be paid to someone else, a loan's payment among it (and a card's, where the payment is
  the spending), in the category its row has, as in the Grid; that it brings a debt down shows in the lower half and
  through its link. `From what is left` is how the rest is shared out: pocket money, a line per adult, and
  the transfers into savings, investment and virtual accounts, in the order someone gives them (the rows' own, as
  under Transfers in the Grid), then the figure that closes the month, which is no row and stays last. These are the
  lines whose amount can follow a rule. A row that moves money into another of the household's accounts stands here
  too, linked to that account (`Goes into Wallet`): the money is still the household's. `Moved elsewhere` holds what
  no account of the household receives: a move that names no account, with the zinc chip `leaves the plan` (net
  worth falls by it). The group was `To savings,
  investments and debts` while the page was cut by what becomes of the money (gone, or still the household's); its
  code name stays `set-aside`. Both headings carry an (i) that says which question they answer. The Grid's `Expenses
  total` is the same figure as the `Expenses` heading (`expensesTotal`: payments in, pocket money and plain
  transfers out).
  **Add controls stand on the columns of the lines above them.** A line has columns before its name: the arrow's
  slot (14 px), then, among rows, the tick's (24 px, 44 px below `md`), 6 px apart; they are
  defined once, in `src/features/statement/lead.ts`, for the lines and for everything that is added under them. An
  add control (a suggestion, `Add row`, `Add account`, `Add a card or loan`) starts with `AddLead`: a 14 px muted
  `+` in the last of those columns, so the `+` sits under the ticks and the words under the names. Under a group
  whose lines are categories (Expenses), and in the lower half, nothing is ticked: the `+` stands in the arrow's
  column and the words under the category or account names. The button that carries a lead has no left padding of
  its own (`LEAD_BUTTON`); an open `Add row` form takes a line of its own and starts on the names' column
  (`LEAD_PAD`). Only the first control of a line carries the lead; `Add category` and `Add virtual
  account` follow it as plain ghost buttons. Browser tests measure the columns, at 1440 px and at 390 px.
  **A line's second line starts under its name.** What does not fit beside a name (its notes, chips and symbols)
  goes to a second line, and on every kind of line that line starts on the names' column, never under the arrow or
  the tick: a row keeps its arrow and tick outside the label, and a line whose name carries its own arrow (a
  heading, a category, an account, a calculated line) is a hanging indent, the label padded by `LEAD_PAD` and the
  name's box reaching back over it (`LEAD_HANG`).
  **The link symbol.** Money that moves between a row of the month and an account of the lower half is one flow
  with two ends, and both ends say so: two chain rings (`Link2`, 14 px, muted, in a 20 px slot like the rule symbol,
  before it) on a row that fills, takes from or pays off an account, and on that account's or virtual account's
  line. It is a button named after the other end (`Pays off Car loan: go there`, `Paid off by Car loan – Payment: go
  there`, `Filled by To savings; Money taken by Car repair: go there`). A card is
  paid off by its row as a loan is, and says so with the same words. Pressing it opens whatever hides the other
  end, scrolls it to the middle of the window, moves the keyboard to it and marks the line for two seconds with
  `bg-muted ring-2 ring-inset ring-ring` (`data-marked`), never with the lime. A loan or a card that never had a
  payment row shows `Link2Off` at half strength (`No row pays off <name> yet: add the row that pays it off`):
  pressing it adds the row and opens its dialog. Savings, investment and virtual
  accounts without a row keep the faint `=` of the rule symbol, which adds theirs, so a line never carries two faint
  marks. A plain row has no link symbol, which is how an unconnected "Car loan" row is told from a payment row. The
  Grid does not draw the symbol.
  **The repeat symbol.** `Repeat` (12 px, muted, an image named `Repeats: Every year (Jan)`, the same words in
  its `title`) marks what is on a schedule: an item a schedule posted, and every row that has a schedule which has
  started and not ended (`runningSchedules`; a month before a schedule starts knows nothing of it). The row
  carries it in every month from then on, also in one where nothing lands; there the empty line adds a muted
  `next Jan 2027` (`nextDue`), so it is not mistaken for a row nobody set up. A row with several
  schedules says `3 items repeat`. A row whose amount simply carries on from month to month has no symbol: that is
  what every row does. The Grid draws the symbol beside the row's name, and the legend names it.
  **The day.** While the household plans its payments by day and method (§12), a line under "Money out" says the day
  its amount goes out on, after its name and its repeat symbol: `1st`, in the tags' muted `text-[11px]`, nothing
  more. A row with one amount says its day; in a row that lists items each item says its own, and the row says it
  only where they share it. A line with nothing to pay, a skipped item and anything that comes in say none. It is a
  button (`Paid on the 1st: show in Payments`, underlined on hover, above the line's own button): pressed, it opens
  Payments on the Statement's month with that payment marked. The Grid does not draw it.
  **Not this month.** What is on a schedule and does not land in the month on screen is still there, grey
  (`resting`, `data-resting`: the name in `text-muted-foreground`, like a note), so a row reads the same in every
  month. A row with nothing this month is one grey line; a schedule of a row that has other things this month is a
  grey line under it, after the month's items (the row opens as soon as it has two lines of either kind). Each says
  `next <month>` and, where the amount would be, what it brings then (`upcoming`), grey as well; that amount is in
  no sum, the line's own amount stays zero and its name for screen readers is `<name>: empty, €60.00 next in Mar
  2027`. A grey line has no tick, since nothing is to be done this month, and pressing it opens the row's dialog,
  where the same schedule is listed.
  Things are added where they will appear: the foot of Income and Expenses holds the Grid's `AddRowInline` (`Add row`)
  and `AddCategoryInline` (`Add category`, a name and Enter), the foot of `From what is left` holds `Add row`, and an
  opened category ends with `Add row to <category>` with that category already chosen. A category is a line from
  the moment it exists, its amount a faint `·` until it has a row, so its first row is added inside it. A new row
  opens its category and the cell editor for its first amount. In the lower half a line that can
  have a goal (an account, a virtual account, a debt, Net worth) shows a 20 px ghost `Target` button after its name on
  hover or focus, always where the pointer is a finger, named `Set a goal for <line>`; it opens the goal dialog with
  what the goal watches settled, so the dialog asks for the amount only. A line of something that is archived (shown
  in the months before it was) has no such button: nothing new is started on it. A goal's detail carries an `xs ghost` `Edit`. An account's balance
  is a button named `<account> balance: <amount>` (`, entered` once it is) that opens the `BalanceDialog` (§8): what
  the account held at the start and at the end of that month.
  The line for what stays in the main account (its name, else `Main account`) is worked out and says so with the
  `calculated` chip; its amount is the same kind of button and opens `CurrentBalanceDialog` (§8). Once the real
  balance is typed for a month the chip goes, the amount is underlined like any entered balance, the line says
  `entered, -€120.00 against the plan`, and its parts (At the start of the month, Kept this month)
  gain `Not in the plan`, so they still add up. The month after is `calculated` again, from the real number. The line
  is that account: no account stands under it. **A loan's or a card's line has parts too**, as quiet `note` lines
  under it when it is opened: `At the start of the month`, `Paid` (below zero; `Drawn again` for an amount below
  zero on the payment row) and, once a figure is typed, `Not in the plan`. They add up to the line's figure, so a debt
  kept in another currency has none, and a month in which nothing happened has none. **A tracked card says `not
  checked against the statement`** in the muted `text-[11px]` words after its figure, in the current calendar month
  only, until a real figure is typed for the start of that month or its end; never in the card's first month, and
  never on a loan. **Installment plans stand under a heading of their own inside Debts**, `Installments`, after the
  loans and cards, with their sum and change: a heading inside a heading wears its hue in the name only and leaves
  the tint to the one above (group id `installments`, folded like the others). A plan's line says how many payments
  what is owed still takes in the muted `text-[11px]` words after its name, `5 of 12 left` (`data-installments`),
  while anything is owed. **A loan or a plan that is paid off asks under its line** (`data-paid-off`), in muted
  `text-xs` on the line's inner indent: `Paid off in November 2026.` followed by an `xs outline` button `Take it off
  the list` and an `xs ghost` button `Keep` (named `Take <name> off the list`, `Keep <name> on the list`). It shows
  in the month of the last payment and every later month that has come, never in a month ahead, never on a card,
  and not once it was answered. `Take it off the list` archives the debt and its payment rows from the month after
  and says so in the undo notice (`"Bike" is off the list from December 2026 on. Household → "Accounts" →
  "Archived" brings it back.`); `Keep` leaves the line at nothing owed. A question on the line itself, not a dialog:
  it waits until it is answered and stands in nobody's way. **Only where two main accounts were open in one month** (an archived
  one and the one that replaced it, or data from before rule B9 until the upgrade has run) each stands under the
  line, before its parts: the account's name in `font-medium`, its own `…` menu, and no amount of its own while the
  plan only knows them together (a faint `·` and the zinc chip `counted together`). In a month whose real balances
  are typed each shows what it really held, underlined like any entered balance. They are listed, not added up
  (`memo`): the parts after them explain the line's figure. Such an account's amount opens `CurrentBalanceDialog`,
  since they are entered together; such a line has no goal button.
  **Accounts are added in the lower half too**, in the same ghost `+` buttons as rows: the foot of the Assets side
  holds `Add account` (main account, other current account, savings, investments, other asset, cash) and, once a savings account exists,
  `Add virtual account`; `Add a card or loan` and `Add installments` sit at the foot of the Debts group, and at the
  foot of that side while nothing is owed. `Add installments` opens the installments dialog (§8); a saved plan opens
  the category its payment row stands in and no dialog, since the row has its amounts already. A new savings or investment account opens the short rule dialog as soon as it is saved, on `The rest`
  for a savings account while nothing takes the rest yet; a new virtual account asks for its monthly amount in its own
  dialog, counting from the month on screen.
  **Changing and removing.** What is added on the Statement is changed and removed there too. A
  row, a category, an account and a virtual account carry a `…` after their name and tags: a 20 px ghost icon button
  (`LINE_MENU`: shown while the line is hovered or the control has the focus, always and finger-sized where the
  pointer is a finger), 20 px so the line keeps its height. On a row it is the Grid's own `RowMenu` (`Row menu for
  <row>`), unchanged. On a category it is `CategoryMenu` (`Category menu for <category>`): `Rename…` (a small dialog
  whose error stays beside the field), `Set estimate…` on an expense category, and removing;
  its rows are kept. On an account, a card, a loan or a virtual account it is `AccountMenu` (`Account menu for
  <name>`, `Virtual account menu for <name>`): `Edit…` (the account or virtual account dialog, which still removes
  at its foot), and `Archive or delete…` (`Delete` while the household is being
  set up; how removing behaves is in §8). So every `…` on the page opens a menu, never a dialog directly;
  the main account's line carries the same menu, and where two were open in the month each carries it on its own
  line under it, and the line then has none. So that a line can hold these beside its own action, every row line that opens
  something is built the way a line with a rule symbol is: its button is its name, stretched over the whole line,
  and the symbol and the menu sit above it. A menu behind an icon is as wide as its longest entry (`w-max`), never
  as narrow as the icon.
  **Putting lines in order.** Rows, categories, accounts and virtual accounts are put in order by dragging, never from
  a menu (`src/components/reorder/`: `Reorder` once around the screens in `App.tsx`, a `DragGrip` in every line that can
  move, `src/store/place.ts` for the saving). With a mouse a line is dragged by its **grip**: lucide `GripVertical`,
  12 px, muted, just before the line's first column, shown while the line is hovered or the grip has the focus
  (`cursor-grab`; named `Move <name>`, its tooltip says how). From `md` up every line of the Statement stands 8 px
  further in to give it that place. A finger holds the line itself for 250 ms, so a swipe still scrolls, and sees no
  grip; the tick, the `…` and the line's other buttons cannot be held. While a line is dragged nothing on the page
  moves: the line is faint where it stands (`data-dragged`, 40 %), its name goes with the pointer on a small card
  (`shadow-md`, above a finger), and a 2 px line in the foreground colour marks where it lands, starting at the
  neighbour's grip; on a folded or empty category the heading is ringed instead. The mark shows only where a drop
  does something. Escape cancels. Who can stand among whom is the line's `scope`: a row among the rows of its section
  in any category, a row of `From what is left`, `Moved elsewhere` and `From accounts` in its own group (these show
  no categories, but rows sort by them: put between rows of another category a row joins it, `categoryBeside`), a category in its section, an account under its heading, a virtual account in its savings account.
  Dropped in another category a row changes category, as `Category…` does: the page marks the row for two seconds and
  the foot of the window says `"Groceries" moved to "Housing".` with `Undo`. Up and Down on the grip move the line one
  place inside its own group, the focus stays on it, and the new place is read out (`Groceries, 2 of 5`). The grip is
  the last control of its line, so the line's own controls keep their order. Where a line is a field to type in (the
  Categories card), the grip is always in view, `size-9` for a finger, and a finger drags by it too.
  **Suggestions.** `Suggestions` in the toolbar (a pressed button with an (i); on while a household is being set up,
  off otherwise) shows the rows a household like this one usually has, where they will
  appear: above the add controls of Income, Expenses and `From what is left` (pocket money is offered there), and
  inside the category a row belongs to (a loan's payment in the category it is usually found in). A category with a usual suggestion opens by itself. A suggestion is not a row, so it is drawn as an add
  control, not as a line: a muted `+`, the row's name in muted medium weight, an (i) that holds its one-sentence
  description (the `InfoTip` titled with the row's name), then a 28 px amount field (`per month`, named `Amount per
  month for <row>`), an `xs outline` `Add` and a ghost `×` named `Dismiss <row>`. The sentence is not printed on the
  line: a new household sees dozens of these at once, and an overview stays readable only while each line is a name
  and its controls (the rule of §8 holds for forms and dialogs, where the explanation stays in place). Enter in the
  field adds the row with that amount from the month on screen on; `Add` with the field empty adds it without one;
  no dialog opens. An amount that cannot be read shows its error under the line and disables `Add`. A suggestion
  that needs an account the household does not have shows an `xs outline` button that makes it (`Add a loan…`,
  `Add a savings account…`, `Add an investment account…`) in place of the field and the button; once the account is
  saved the suggestion takes its amount like the others and its row links to the account by itself. Every
  suggestion of a place is listed, the usual ones first; there is no "more" link. `×` takes a suggestion off the
  page for good (the undo arrow brings it back, and `Add row` can still make that row by hand). Each block is a
  group named `Suggestions for <part>`. Under Assets the same line offers an account most households have (`Main
  account`, `Savings`), its description behind the same (i); its `Add` opens the account dialog with the name and
  type filled in.
  **The guided setup.** While a household is new (`Household.setupOpen`), a dense island "Setting up" with an (i)
  sits between the toolbar and the month and stays at the top while the page scrolls (`sticky top-0 z-30`, a hairline
  shadow). It leads through the main things a household gives the page, one step at a time, in the order they build
  on each other: `Your first income`, `Your first expenses`, `Savings, and where the rest goes`, `Your first virtual
  account`, `Your first investment`, `Loans and cards` (`setupSteps` in `src/store/suggestions.ts`; savings comes
  before the virtual accounts because a virtual account sits inside a savings account). The title row carries
  `2 of 6` and a ghost `Leave setup`. The body holds the steps as numbers, the step's prompt in `text-sm
  font-medium` with one muted sentence under it, and the buttons at the end. A number is a 24 px round outline
  button (32 px where the pointer is a finger) named `Step 2, Expenses: still to do`; it shows a check once its
  step has what it asks for, and the step the guide is on is the pressed one, in the lime. Pressing a number goes
  to that step. The buttons: a ghost `Back`, then `Skip` (outline) while the step has nothing yet and `Next`
  (default) once it has; both move on, so no step can block. The last step ends with `Finish`. A step may carry one
  button of its own before them (`Choose where the rest goes` in step 3, once there is a savings account and nothing
  takes the rest). The numbers sit beside the prompt where there is room and on a line of their own below `sm`.
  Moving to a step scrolls its part of the page to just under the guide and puts the cursor in the first field.
  **Lit and locked.** A step lights the part of the page it is about and locks the rest (`setupFocus`): step 1 the
  Income group, step 2 the Expenses group, steps 3 to 5 the Assets side with the second group on the right (`From
  what is left`, where what is saved shows; step 3 offers pocket money there), step 6 the Debts side with the
  Expenses group, where a loan's or card's payment shows. A locked
  part is dimmed (`LOCKED` in `lead.ts`: `opacity-40 saturate-50`) and `inert`: it takes no press and no cursor and
  is not read out, but it still shows its amounts and still counts. A side with nothing lit is locked as a whole; in
  a side that is partly lit only the groups that are not lit are locked, so nothing is dimmed twice. `Per person`
  is locked on every step. The toolbar, the guide and every dialog always work. `Skip`, a number and `Leave setup`
  are the ways past a lock, and nothing stays locked once the guide is gone. Suggestions are offered in the lit part
  only, and only the step's own (`stepSuggestions`): the usual accounts in step 3; the usual virtual accounts in
  step 4, at the foot of Assets where they will sit (`Suggestions for Virtual accounts`; while the guide shows they
  are not offered among the expenses); the investment rows in step 5 and the loan rows in step 6, in the second
  group. In steps 3 and 5 `Add account` starts on the type the step asks for.
  A step that gets its first row does not move the guide on: it stays until it is told to. The step is kept per
  household across reloads (`casa.setup.step`). `Finish` and `Leave setup` hide the guide for good and turn the
  suggestions off (the undo arrow brings it back); the page works the same without it. The Statement opens on the
  household's first month while the guide shows.
  **Category estimates.** An expense category can carry an estimate: what it should come to in a month, typed before
  its rows are known. The category line then reads `estimate €1,450.00` in muted `text-[11px]` after its name, and
  its last line is `Not broken down yet` with the `automatic` chip, the estimate minus the category's rows, on the
  estimate shade until it is ticked. It shrinks as rows are added and is gone at zero; once the
  rows add up to more, the category shows their sum and still names its estimate, with no mark for being over. The
  line is a button that opens the estimate it comes from, and the category's `…` menu holds `Set estimate…` /
  `Change estimate…` after `Rename…` (not a button at the category's foot, which keeps `Add row to <category>`
  and the suggestions only). `Add category` under Expenses takes an optional estimate
  (`Estimate`, `EUR per month, optional`), so a category can be a name and a number and count at once. The engine
  keeps the estimate on a row of kind `category-estimate` in that category, so every screen counts the same rest:
  the Grid shows it as an automatic row named `<category> – Not broken down yet`. "No category"
  and income categories have none.

## 8. Controls

- Buttons: `size="sm"` (28 px) for a toolbar's main action (`Balances…`, `Export now`), `size="xs"` (24 px) for
  everything else in toolbars, lists and islands, `icon-xs` for icon buttons in toolbars. Dialog footers keep the default
  size. **A dialog is never taller than the window** (`max-h-[calc(100dvh-2rem)]` on `DialogContent`): what does not
  fit scrolls inside it (`overflow-y-auto overscroll-contain`), and its footer sticks to the foot (`sticky`, on an
  opaque mix of muted and popover so the lines passing under it do not show through), so Save and Cancel stay in
  reach under a long list. Variants: `default` (lime) for the primary action or the active toggle, `outline` for the rest and inactive
  toggles, `ghost` for quiet actions (Edit, Cancel), `destructive` for the irreversible. Toggle idiom:
  `variant={active ? 'default' : 'outline'}` (the entity-kind picker under People & things).
- `MonthPicker`: two `icon-xs outline` buttons around the month as an `h2 text-sm font-medium`; lives in an island's
  first line (Schedules), and in the Statement's toolbar only while a household is being set up (afterwards the strip
  of months changes the month, §7). At the last planned month the Next button gives
  way to an `xs outline` `Add <year>`, the Grid toolbar's action: the plan always ends in a December and grows a calendar
  year at a time (`planEnd` in `src/store/months.ts`; this year's December, next year's from October on).
- One name per idea, the same in every control: a repeating amount is a **schedule** (dialog "New schedule" / "Edit
  schedule", button "Add schedule", never "recurring item"); how a transfer into an account, or an adult's pocket money, is worked out is its **rule** ("A fixed amount", "A
  percentage of income", "A percentage of one income", "A percentage of what is left", "The rest"; for pocket money
  "A percentage of <Adult>'s income" in place of the rest), set under "How the amount is set" in the row's dialog and nowhere else. There is no household-wide pocket money
  total: each adult's line has its own amount or rule; money
  set aside is a **virtual account**, never an envelope.
- Rates are always spelled with both codes in the orientation whose number is ≥ 1 (`1 EUR = 1.08 USD`, `1 USD = 48.58 TRY`;
  `readableRate` in `src/features/household/fxDisplay.ts`); the rates table's columns read `1 EUR in USD` and store
  `base/foreign`. **A row's currency is chosen where its amount is typed**: the cell editor carries a narrow select of
  codes (`w-24`, named `Currency of <row>`, the household's own first) beside "Amount in <code>", and on a line
  "Amounts in" above the items when itemized; it is the row's currency for every month, saved with the amount as one
  step, and a muted sentence says so once it differs. A row the app works out, a follower and a month that carries
  another currency have no select; "Currency…" in the row menu stays for changing it without an amount.
  **The digits stay, in every month**: a row moved to a currency that counts other decimals (krónur have no cents)
  has the amounts of its months and schedules written again in the new unit, in the same step (`keepDigits`), and
  what the dialog says before saving reads them that way (`rowInNewCurrency`). **A form that reads an amount for a
  row reads it in the row's currency** and names the code in its label: the schedule form's `Amount (ISK)`
  (`rowCurrencyOf`); the list of schedules shows each amount in its row's currency.
  **A row's category is shown and changed there too**: on the line of the `Single amount | Itemized` tabs, at its
  right end (under the tabs where there is no room), a muted `Category` and a `w-40` select named `Category of <row>`
  with the section's categories and `No category`. It is the row's, for every month, and is saved with the amount in
  the same step; once it differs a muted right-aligned sentence says `Once saved, this row is under Fun, in every
  month.` Saved from the Statement, the page then shows where the row went, as for a new row: its new category opens
  and its line is marked for two seconds. Only rows the Statement lists under categories have it (plain income and
  expense rows, and a payment to a loan or a card, `isPayOffRow`; in a section that has categories). A loan made with its row has no category, so the dialog that opens for
  the amount is where it gets one. "Category…" in the row menu stays, with `New category…`. A currency
  without any rate is fetched as soon as it is picked, so the rate line can answer before the save.
  **"Comes out of" names an account, never a kind of money.** The list (`fundingOptions` in
  `src/features/grid/funding.ts`, the same in the cell editor, the row menu's "Comes out of…" and the schedule form)
  runs `This month's income`, then every account an expense can come straight out of, each under its kind and in the
  accounts' own order (`Savings account: <name>`, `Investment account: <name>`, `Other asset: <name>`, and
  `Cash: <name>` for a cash account and `Current account: <name>` for an other current account, which stand with the
  other assets), then `Virtual account: <name>`. The main account is the month's income and is not listed; a card or a loan is not a
  source. What was set to the old `Savings balance` reads under the name of the account it has always come out of
  (the first savings account) and is rewritten only when another entry is picked; an archived account stays listed
  only while the row or an item still names it. The account that pays falls by the amount and the month's leftover does not.
  **An account kept in another currency is moved in its own currency.** Whatever goes into or comes out of a savings
  account, an investment account, a card, a loan or an other asset counts as typed when the row is in the account's
  currency, and at the month's rate otherwise (the rest of the month and a percentage rule are household-currency
  amounts, so they arrive converted). A virtual account is kept in the currency of the savings account that holds it
  (rule X14) and moves by what that account receives and pays for it. Its form lists a foreign savings account with
  its code (`Dollar savings (USD)`), asks `Already in it (USD)`, and says under `Held in` in a muted line `Kept in USD,
  as "Dollar savings" is: …` (`pool-currency`); moved to a savings account in another currency it says why in a
  `role="alert"` line (`pool-moved`) and Save waits. `Set aside each month` and a top-up stay in the household's
  currency and arrive converted; the top-up dialog says so and gives the virtual account's figures in its own
  currency. The Grid draws its row in its currency with an `in EUR` sub-row, the Statement its household-currency
  figure with the code chip and its own figure beside it, as for an account; its change counts the rate's move.
  The cell editor's rate line (`src/features/grid/RateLine.tsx`) sits under an amount in another currency:
  `≈ €3,120.00 · 1 EUR = 1.084 USD · [ECB] 2 Nov 2026` with the table's chip tones, a ghost `xs` "Change this month's
  rate…" that reveals an inline input (one rate per currency per month), and "Use the ECB rate again" while the rate is
  manual. The ECB day is the latest published one while the month runs and its last working day once it is over.
  **"Record the conversion…"** (`src/features/grid/ConversionPanel.tsx`, rule X10) stands under a single amount and
  under each item that is not on a schedule, wherever money is really changed into another currency on its way
  (`conversionCurrency`): an amount in another currency that goes through the main account, or a household-currency
  amount that moves an account in another; never for a dollar expense out of a dollar account. An outline `xs` button
  with an (i) opens an inline `rounded-md border` panel, "What the amount came to": `In <other currency>` and
  `1 EUR = [ ] USD` (read the usual way round, fixed while the panel is open), then `Official rate of [date] [Use]`
  (the month's last day, or today in a month that runs; the service answers with the last working day on or before
  it, shown as `ECB rate of <day>`). Of the three figures, the amount as typed, the other amount and the rate, the
  two typed last give the third, so typing the other amount and the rate writes the amount into its field. A sentence
  under them says both amounts and that a new rate for the month leaves them alone. `Done` closes the panel, `Cancel`
  puts back what was there. Recording sets the amount to Done; the dialog's Save stores it with the amount, and no
  other button saves. Closed, the line reads `= $3,300.00 · 1 EUR = 1.1000 USD · [recorded] 30 Jan 2026 (i)` (sky
  chip) with ghost `Change…` and `Remove`, and under it, while the amount is not Done, `Counts once the amount is
  Done; until then the month's rate does.` While it counts, the rate line above it leaves out its `≈ €…`: the
  conversion's line says what the amount counts as. A row whose month holds a recorded conversion keeps its currency: picking
  another says which month in the dialog's `role="alert"` line, and Save waits. **On the Statement the month's rate is a
  chip in the toolbar** (`RateChip`, after the legend and before the month's primary action; `data-testid="month-rates"`),
  once for every other currency the month on screen counts in (its rows and accounts, and a main account from before rule B9): the
  rate alone, `1 EUR = 1.084 USD` (`No USD rate` while there is none), in the tone of where it came from (zinc ECB or
  carried, sky yours, amber forecast, rose missing), so the page carries one small tag and no line of its own. The
  chip is a button: it opens a popover with the source in words, a field to type a rate for this month (`Save rate`),
  `Use the ECB rate again` once the rate is yours, and the (i) text inline. A household with one currency shows
  nothing.
  **How the months to come run is said per currency**, on the rates card under Household: a group "Months to come"
  with an (i), one line per currency (`data-testid="forecast-<code>"`): the code, a `w-56` select named `Months to
  come for <code>` ("Follow the recent trend", "Hold the last rate", "My own change per month"), for the third a
  `w-20` field named `Change per month for <code> in %` followed by "% a month", and a muted sentence that says what
  the choice does (`+1.00% a month on average over the last 12 months; the change fades out.`, or that less than a
  year of rates holds the last one). The two whole choices save when picked; a change of one's own saves with its
  number, on leaving the field or with Enter. A month after the last official rate carries the amber chip
  `forecast` unless a rate is typed for it.
- **An amount field takes a sum.** Every field that asks for money reads what is typed through `parseAmount`
  (`src/app/format.ts`), which adds up a run of `+` and `-` (`7352.21+7.96`, `1200-150+30`, spaces allowed, each
  number in either number format). While the field holds a sum, `AmountHint` (`src/components/AmountHint.tsx`)
  says what it comes to under the field: `= €7,360.17`, `text-xs` muted with tabular digits, and nothing for a plain
  number. Saving stores the result; the sum itself is not kept. In a row of fields (an item of the row's dialog) the
  line stands under the amount alone and the row's other fields stay on their line (`items-start`). Multiplying and
  dividing are not worked out, and their signs (`*`, `/`, `×`, `÷`, an `x` between two numbers) are never dropped
  from what was typed: where the field would say it cannot read the number it says `Only + and - can be used in an
  amount.` instead (`unreadableAmount`). Percentages and rates are not amounts and take one number.
- A currency is always chosen from a list, never typed: `currencyChoices` in `src/app/currencies.ts` (the household's
  own first, labelled `EUR (household currency)`, then the rest of the fifteen in `CURRENCIES`, rule X13; a code in
  use that is not on the list stays selectable, also after another one is picked in the same dialog). The official rates are kept up to date by the app itself (`useAutoRates` in the app shell, rule X11): once a day
  per household and currency on each device, after the first sync, it fetches what is open (`refreshRates`): the
  latest rate for the running month, the last working day's for a month that ended, every month of a currency that
  is new. Only currency codes and dates are sent. Nothing on screen announces it; the chip and the day beside a
  rate say what it is. A fetch that fails is tried again when the device is back online or the app is opened again;
  the amounts stay as they are meanwhile, and "Fetch ECB rates" on the rates card under Household asks at once. For
  a currency the ECB does not publish the amounts stay unconverted and that card is where a rate is typed. A field
  of the rates table that is emptied takes the official rate back; it never leaves a month that is over without one.
- A row's menu (`src/features/grid/RowMenu.tsx`) runs Rename…, Category…, Belongs to…, Currency…,
  then Treat new values as…, Comes out of…, Deducted from an income… (spending rows, followers included; it names the
  income once set), the account verb, Follow another row…, then Archive or delete… or Restore. The account verb says
  what the row's account is for (`Goes into…`, `Comes from…`, `Pays off…`, `Paid into…`; a row that moves money
  says `Goes into…` too, and its dialog lists the accounts with a balance and `No account: the money leaves the
  plan`); an ordinary expense
  row names no account and has no such item (which account the money comes out of is "Comes out of…", and that it
  is paid with a card is said under "Usually paid…"). One that still names an account, from before schema 23 or kept
  for the overview, shows `Paid from…` with that account and `No account`, so the link can be taken off and nothing
  else; the store refuses a new one. `Pays off…` lists loans and cards alike. **`Paid by…`** is in the
  row menu of every row under Money out once the household has two adults (and on a row that names somebody
  already): a `sm:max-w-md` dialog with one `PaidBySelect` behind an (i) and a muted sentence that it is a mark and
  changes no figure. `PaidBySelect` (`src/features/payments/PaidFields.tsx`) is the one control for it everywhere:
  its first choice says nothing itself and names what then counts (`Household`, `As the method: Sam`, `As the row:
  Sam`), then `Household` as an answer of its own where the first choice names a person, then the adults. The
  amount's dialog shows it for the row under "Usually paid" (`row-paid-by`, saved with the amount in one step) and,
  in a month that lists amounts, as a quiet line on each amount beside "Paid on" (`item-paid-by`); the Calendar's
  "Payment" dialog shows it under the day and the method, with a sentence that says whether it is written for the
  row or for this month's amount. **On the Statement a line says who pays** in the muted `text-[11px]` words after
  its name, `Sam pays` (`data-payer`): on the row where its amounts agree, on each item where they differ, and
  never for the household. Belongs to offers the
  household, an Adults group and an Other people & things group (`name · kind`), and nothing else: who a row is for
  is what "Per person" under the Statement counts and what a pocket money rule's "percentage of <Adult>'s income" is taken of.
  There is one way of sharing money (each adult's income lines are what they put in), so no screen asks for a mode,
  a split or who pays for a child, pet or thing; Deducted from lists the live income rows after "Nothing: a normal expense" (an archived income the row still points at stays listed as "<name> (archived)");
  Follow another row shows "Share (%)" once a row is chosen (100 mirrors it). Each dialog's help sentence is the
  `HELP` text of its field, so the (i) and the explanation never drift apart.
- `TabBar` switches an island's view (`src/components/ui/tab-bar.tsx`); `ViewToggle` filters a list
  (`src/components/ui/view-toggle.tsx`); `Segmented` stays for a form field with a few options (certainty, applies to).
- Native `<select>` through `NativeSelect` for form fields; `MonthField` for months (Safari has no month input).
- Checkboxes are the native `Check` (16 px) in forms and in lists that tick things off (a schedule's months). The
  Statement's `Tick` (`src/components/Tick.tsx`) is a `role="checkbox"` button of 44 × 44 px whose face is the `DoneDot`
  at 20 px (`aria-checked` true, `mixed` or false), named `<line> done`; one tap marks done, a second tap goes back to
  the row's default. From 768 px it is smaller through `className` and `dotClassName`. Automatic rows (the rest, a row
  a rule works out, followers) tick through `Cell.markedDone`.
- **A month's balances are a pair of fields per account** (`BalanceFields` and `useMonthBalances` in
  `src/features/grid/`): `At the start` and `At the end`, both `h-8`, right-aligned and tabular. A field with a number
  is a real balance. An empty field stands for the calculated amount: the amount is its placeholder and a muted
  `text-[11px]` `calculated` sits under it. Under a typed end the same line reads `Difference +€270.84`; under the
  start of an account's first month it reads `opening amount` (that start is the account's opening amount and cannot
  be emptied). A real 0 is written as `0`, never as an empty field. The start of a month is the end of the month
  before, one stored number, so a typed start corrects that month too; it runs through the engine as
  it is typed, so the calculated end an empty field shows is the one it will give. Only a field that reads
  differently from when the dialog opened is saved (`setMonthBalances` in `src/store/monthBalances.ts`). There is no
  "use the calculated amount" button: emptying a field is that. The pair is used three ways:
  - **The balance dialog** (`BalanceDialog.tsx`, `<account> · <month>`): one pair across the width, each field under
    its own label (`At the start of <Month>`, `At the end of <Month>`), under a `dl` with `Calculated for the end`
    and, for an investment account, `Deposited so far` and `Return so far`. **For a loan or a card** each label has a
    second line that says on which side of the month's payment the figure stands (`before this month's payment`,
    `after it`), the description reads "What the statement says is owed: …", and in the current calendar month the
    cursor waits in the start field, the figure a statement brings (in every other case: the end field).
  - **The main account's dialog** (`CurrentBalanceDialog.tsx`, the same frame, titled `<name> · <Month>`): one pair,
    `At the start of <Month>` and `At the end of <Month>`, with the plan's own figures in grey in the fields, as in
    `BalanceDialog`. **In a month where two main accounts were open** (an archived one and the one that replaced it)
    there is a pair per account, each beside its name. The plan only knows the two together, so a muted line says
    `Calculated, together: €60.00 at the start, €78.00 at the end.` and the fields have no placeholder. Both or
    neither, for the start and for the end: a half-filled moment says "Both main accounts were open in this month,
    the one archived and the one that replaced it: fill in both, or leave both empty to use the calculated amount."
    in place and saves nothing. `Together at the end` and `Difference` show as soon as every end holds a number. The
    difference is shown, never booked as spending: where an account takes the rest, extra spending would lower that
    transfer in the plan, not the main account.
  - **The month's balances dialog** (`MonthBalancesDialog.tsx`, `Balances for <Month>`, `sm:max-w-xl`): opened by
    `Balances…` on the Statement and `Balances for <Mon YYYY>…` in the Grid's month menu. Every account that has a
    balance in the month, under the Statement's headings as `text-xs font-medium` lines (the main account first and
    without one, `Main accounts` where two were open, `Savings accounts`, `Investment accounts`, `Other assets` with
    the other current accounts and cash, `Debts`, with the muted line "What the statement says is owed: the start is
    before this month's payment, the end after it." under that heading), the column heads `At
    the start` and `At the end` once at the top; on a phone the name stands on a line of its own above its pair. A
    household without an account that has a balance reads `No account keeps a balance yet.` in their place. Under
    the fields, while something in the month is not ticked, a `Check` `Count everything in <Month> as done` with
    the muted line `Ticks every line of the month. No amount changes.`; it is set when the dialog opens for a month
    that is over (`isPastMonth`) and not for the current month or a later one. Footer: Cancel, `Save`. What was
    typed and the ticks are one step, so one Undo takes both back (`setMonthBalances` with `done`).
- The estimate dialog (`src/features/statement/EstimateDialog.tsx`), titled `Estimate for <category> · <month>`: one
  amount in the household currency with an (i) (`row.categoryEstimate`), then two read-only lines that follow what
  is typed (`Rows this month`, `Not broken down yet`; a muted sentence when the rows already add up to more), then
  "Applies to" as a `Segmented` (`This and following months` / `Only this month`), which opens on `Only this month`
  for an estimate that is that month's alone, with the sentence that says what saving does to other months under
  it (see the cell editor). Footer: a ghost `Remove estimate` when there is one, Cancel, Save.
- **A dialog saves once.** Its buttons are disabled while a save runs, and the save itself refuses a second start
  (`useSave` in `src/features/grid/RowDialogs.tsx`, the cell editor's `run`), because Enter in a field is not a
  button: pressed twice, it must not add a top-up or a virtual account twice. A field that cannot be read says so
  when Save is pressed and nothing is stored: never a silent zero (an item's amount in the cell editor included).
- **A third currency is refused where it is picked** (rule X15). In the row's dialog and in the row menu's `Comes out
  of`, `Goes into`, `Follow another row` and `Currency`, a choice that would make one amount count across three
  currencies shows the store's own sentence at once, in a `role="alert"` line (`third-currency`) under the field (in
  the row's dialog above its footer), and Save waits until the choice is changed. The sentence names the two
  currencies the amount accepts and the account or currency that would be the third: `"London hotel" is in GBP, so
  it can come out of an account in GBP or in EUR. "Dollar savings" is in USD.` The account form, the schedule form
  and the virtual account form get the same sentence from the store when Save is pressed, in their alert line.
- **"Repeats": how an amount repeats is set where it is typed.** The cell editor asks it under the amount and under
  every item; there is no second form on the way (the long schedule form stays under Household → Schedules for the
  rest: the account, whose it is, an end month, notes). That form names no month, and its description says what
  follows from it: `Lands in each of its months. A changed amount, source or rhythm counts from <current month> on:
  earlier months keep what they had. "From month" and "Until month" count as you type them.` A schedule that ended
  in a month that is over refuses a new amount in the form's `role="alert"` line and says where to change it;
  `Reactivate` in the list's menu runs a schedule again from the current month. A change from a month on leaves
  the earlier months their own entry in the list, muted and marked `(ended <Mon YYYY>)`; that entry has neither
  `Reactivate` nor `End after`, because the schedule runs on under the newer one. One set of words everywhere: `Every month`, `Every 2 months`,
  `Every 3 months`, `Every 6 months`, `Every year`, `In chosen months`, `Only this month` (`describeCadence` writes
  them as `Every year (Jan)`, `In Mar, Sep`). `Every month` is a rhythm of a schedule and nothing else: the choice
  that an amount counts from a month on is called `This and following months` wherever it is offered (a single
  amount, the total of a list, a changed scheduled item, a category's estimate, the cash buffer).
  - *A single amount*: a fieldset "Repeats" with an (i) (`cell.repeats`) and a `Segmented`: `This and following
    months` (the amount counts from this month on and replaces what later months held: the plain carry-forward, no
    schedule and no symbol), `On a schedule`, `Only this month`, with the chosen option's sentence under it. `On a schedule` shows the
    `RepeatField` (`src/features/recurring/RepeatField.tsx`) labelled "How often"; it starts on every year in the
    month on screen. A row a rule can work out, the rest and a category's estimate are not offered a schedule.
  - *The choice starts from the month, not from habit.* A month whose amount is that month's alone opens on `Only
    this month`; a month with an amount of its own that runs on opens on `This and following months`; only a month that carries
    what came before (or is empty) opens on the choice made last, which is remembered when it is picked, never
    when a dialog merely opens. Saving a dialog without touching the choice therefore leaves the month what it
    was: ticking an exception as done does not turn it into an amount for every later month. "The total" of a
    list follows the same rule.
  - *The sentence under the choice says what saving will do to other months* (`data-testid="scope-says"`, muted,
    `text-xs`; `src/features/grid/followingText.ts`). It is worked out by the function the save runs
    (`planFollowing` in `src/store/actions.ts`) from what is typed in the form, so it changes as the amount is
    typed and cannot disagree with the save. Under `This and following months`: `The amount stays in every later month until you
    change it.` while no later month is touched; otherwise `Counts from March 2026 on. Replaces what you typed for
    Jul 2026 and Sept 2026. Oct 2026 is ticked as done and keeps its amount.` (months by short name; beyond four,
    `and 2 more months`). Under `Only this month`: `Only March 2026. April goes on with €1,200.00.`, or `April
    stays empty.` on a row that had no amount. Under "The total" of a list the same effects follow the sentence
    about the total. The estimate dialog has the same line under "Applies to" (`The estimate stays in every later
    month until you change it.`, `April has no estimate.`). A change that reaches other months is always said in
    words before it is saved, never only after.
  - *A row for one month alone.* Under `Only this month`, below its sentence, stands a `Check` "Show this row in the
    other months too", ticked. Unticked, the row is archived from the month after in the same step as the amount, and
    the sentence says so: `Only December 2026. The row shows in no other month. To bring it back, tick the box again,
    or use "Restore" under Household → "Archived rows".` It is there only while the amount is the row's only one and
    nothing else needs the row (`canStandAlone` in `src/store/alone.ts`), for a new row and for an old one, and under
    "The total" of a list too. Such a row opens with the box unticked; ticking it, or choosing an amount that reaches
    other months, brings the row back. It always starts ticked: no choice is remembered.
  - *The `RepeatField`*: one line in `text-xs`: a muted word, a `NativeSelect` (`h-7`) named `Repeats, <what>`,
    then `in` or `from` and a month select where the rhythm needs a month, or twelve small `Check`s for chosen
    months (a group `Months, <what>`, 4 across, 6 from `sm`). Under it a muted sentence always says where it lands
    (`landsText`): `Lands in Feb, May, Aug and Nov.`, `Lands in January each year. Not in November 2026; next:
    January 2027.` A rhythm asked another way keeps its months.
  - *Itemized*: every item carries the line under its fields, named after the item; a new item starts on `Only this
    month`. An item set to repeat becomes a schedule from the month on screen when the dialog is saved, named after
    the item. Changing a scheduled item's rhythm counts from the month on screen (`Counts from November 2026; earlier
    months keep what they show.`), and `Only this month` ends it after this month (`Ends after November 2026.`); the
    question "Apply the change to" is asked only while the rhythm itself is unchanged. A change that counts from
    this month on replaces what a later month was given of that item for itself, and says so first, under the
    choice (`data-testid="schedule-replaces"`, muted, `text-xs`): `Replaces what you typed for Aug 2026.` A month in
    which the item is ticked as done is never named: it keeps what was paid. The same sentence follows `Counts
    from …` for a schedule that lands in other months.
  - *What lands in other months* is listed too, in every month (`data-testid="elsewhere"`): a dashed box per
    schedule of the row with nothing in this month's list: the symbol and its name muted, its amount as a field, a
    bin (`Stop <name>`: `From <Month> on`, `All occurrences`) and the same `RepeatField` without `Only this month`.
    A change there counts from the month on screen.
  - *A name can always be typed over.* An item's name is a field whether the item is plain or on a schedule (the
    `Repeat` icon stands before the field of one that is), and so is the name in a box of what lands in other
    months (`Name of <name>`). Typing over the name of something that repeats renames it, not from a month on but
    as the same thing under a better name: every schedule of the row that carried the old name and every item they
    posted take it (`planRename`), and a muted line says `Renamed from "Gym" in every month.` An emptied name keeps the one it has. The name takes what the other fields leave: the dialog is
    `sm:max-w-2xl` and the item grid `minmax(0,1fr) 6.5rem 7rem 8.5rem 2rem`.
  - *Removing what repeats is done at once and never closes the dialog.* An item's bin asks `Only this month`,
    `This and following months` or `All occurrences`; the answer is a step of its own (it does not wait for Save),
    the item leaves the list, and a muted `role="status"` line says so: `"Films" is removed from November 2026 on.
    What you typed here is still unsaved.` Everything else typed in the dialog stays as it is until Save or Cancel.
    When the row's last schedule goes this way, the row is an ordinary row again: the line that carried the month
    before's amount becomes an item of its own with that amount (first in the list, without a name), and "The
    total" is asked again under the list.
  - *The line under the list.* While nothing in the row repeats by itself it is a fieldset "The total" (`This and
    following months`: later months show the total as one amount; `Only this month`). Once something does, it is one sentence
    in the foreground colour, said before saving because the row then stops carrying anything else forward: `From
    December 2026 this row shows only what repeats: Physio €45.00.` (or `Nothing lands in December 2026.`).
  - The save is one step and one undo (`saveRowMonth` in `src/store/rowMonth.ts`). The months before a row's first
    schedule keep the amounts they carried (`pinCarriedMonths`).
- **One dialog per row: the amount and the rule together.** The cell editor (`src/features/grid/CellEditor.tsx`),
  titled `<row> · <month>`, is the only dialog a row has, on the Statement and in the Grid. For a row that can carry
  a rule (the transfer that fills a savings account, an investment account or a virtual account; an adult's pocket
  money) it starts with **"How the amount is set"** (`RulePicker` in `src/features/rules/RuleDialog.tsx`): a
  `Segmented` (`A fixed amount`, `A percentage of income`, `A percentage of one income`, `A percentage of what is
  left`, `The rest`; for pocket money `A percentage of <Adult>'s income` in place of `The rest`) with an (i) and the chosen option's sentence under
  it (for the rest, also what a month that overruns does to that account). What follows depends on the choice:
  - `A fixed amount`, in a month whose amount is typed: the editor's own fields (Single amount / Itemized, the
    amount, "Repeats", "How sure") and its footer (Clear, Cancel, Save).
  - A percentage or the rest, and any choice in a month the app works out: the rule's fields (`RuleFields`): that
    option's one field (`Amount per month in <CCY>` or the percentage), then "Counts from" as a `MonthField` with an
    (i) and the sentence that earlier months keep their amounts and what was typed from that month on is replaced
    (for an amount per month it adds `A later month in which the amount is ticked as done keeps it.`; it starts on
    the month the dialog was opened from, also when that month is over), then two read-only lines that follow what is typed: what the
    row gets in that month, with the sum the percentage is taken of (for pocket money naming whose income, `10% of
    €4,200.00, Sam's take-home income`), and what is then left for the rest (or as leftover). `A percentage of one
    income` adds "Which income" before the percentage: a `NativeSelect` of the live income lines (money taken from
    accounts is not income and is not listed); the amount is that line's take-home, what it brings in minus what is
    deducted from it, and the first read-only line names it (`100% of €255.00, Robin – Child benefit`). Without an
    income line the field gives way to a sentence that says to add one, and when the line the rule named is gone,
    a muted sentence under the list says so; such a row gets nothing and the Statement says why in a warning. A muted sentence says
    so when the rest would move from another account or stop being taken. The figures and every refusal come from
    running the save on a copy, so the dialog never shows a number or allows a Save the store would not. Footer:
    Cancel, Save.
  The dialog opens on how the month's amount is set now: on the rule in a month the app works out, on `A fixed
  amount` in a typed one. A typed month on a row whose other months a rule works out is for that month alone: "Applies
  to" gives way to a muted sentence that says so, `Clear` reads `Clear (back to the rule)`, and saving never holds
  the next month (`freezeNext` in `src/store/actions.ts` leaves a row with a rule alone). Rows that cannot carry a
  rule show the amount fields only.
- The short rule dialog (`RuleDialog` in the same file), titled `How much goes to <account>?`: the picker and the
  rule's fields by themselves, for a savings account, an investment account or a virtual account that no row fills
  yet. It says that saving adds the row (`To <account>`), and it is what a new savings or investment account opens
  as soon as it is saved.
  A pocket line that still is a share of the pocket money total from before says so in the description; saving
  gives it its own rule from the chosen month on.
- The top-up dialog (`src/features/statement/TopUpDialog.tsx`), titled `<virtual account> is short in <month>`: one
  sentence with what comes out, what it holds and what is missing; "Top it up from" as a `Segmented` (the virtual
  account's own savings account first, as `<account>, not set aside · <free amount>`, then the other savings and
  investment accounts with their balance, then `This month's income`) with a sentence for the chosen source; the
  amount, pre-filled with what is missing; and under `<month> will then show` the lines the save will leave (`Money
  in · From <account>`, `Money out · To <virtual account>, this month`, the virtual account's balance), worked out on a
  copy. Footer: a ghost `Not now` on the left, `Top up` on the right. `Not now` changes nothing. When a rule works
  out what the virtual account gets that month, a muted sentence under the source says what the top-up does to it:
  the month keeps what the rule gave so far as a typed amount beside the top-up, and the rule goes on the month
  after; for the account that takes the rest, that the month then keeps what is left over or short in the main
  account. A change to how a month is worked out is said before it is saved, never found out afterwards.
- The installments dialog (`src/features/household/InstallmentDialog.tsx`): a new installment plan, from the
  Statement's `Add installments` and from `New installment plan…` in the row form. Title `Installments` with a
  description that says what a plan is. `What` (the plan's name, placeholder `e.g. Sofa`), then three fields in one
  row, `Each payment (<CCY>)`, `Payments` and `Total (<CCY>)`, with `Fill in any two of these; the third is worked
  out.` and an (i) under them: the two typed last are the plan's, and the third field shows what they come to
  (`data-worked-out`); typing into it makes it one of the two. Amount fields take sums (`AmountHint`). `First payment
  in` is a `MonthField` with an (i) and the muted sentence that it may be a month that is over. `Category` (the
  household's expense categories, when it has any) and, while payments are planned by day and method, `Paid on` and
  `Paid with`. **One line under the fields says what saving makes** (`plan-summary`, `font-medium tabular-nums`):
  `12 payments · €1,200.00 in all · last one in October 2027`, or for a plan that runs already `3 of 12 left ·
  €150.00 still owed · last one in January 2027`; a muted second line names a smaller last payment (`The last
  payment is €333.32.`). What makes no plan is said in the same place as a `role="alert"` line, with the button
  disabled: a count that is no whole number, figures that do not fit, a plan whose payments are all over (`The last
  payment was in October 2026, so nothing is left to plan.`). The button says `Add installments`.
- The account dialog (`src/features/household/HouseholdAccountDialog.tsx`), one for the Household screen and the
  Statement. A loan that was entered as an installment plan says so in a muted line under the type's sentence
  (`acc-plan`: `Installment plan: 12 payments of €100.00, €1,200.00 in all, from November 2026 to October 2027.`);
  the plan is read there and not edited, the loan's own fields correct what is owed. On the Household page such an
  account wears the chip `installments` and its `… of … left`. The short form asks what every account needs: `Name`, `Type` with the type's sentence under it, and
  one amount whose label says what it is and when: `Holds at the start of <Month> (<CCY>)`, `Owed at the start of
  …` for a card or loan, `Worth at the start of …` for another asset. A card asks nothing more: it has no mode.
  Everything that has a usual default sits behind a `More options` disclosure (a chevron button that names what it
  holds while closed): currency (a `NativeSelect`), opening month, owner, tracking, net worth, and for investments growth, projection and when
  deposits count. **One main account** (rule B9): `Main account` is in the type list only while the household has
  no open one, or on the main account itself, and the list then starts on `Other current account`; the main account
  has no currency select, a muted line in its place says it is always in the household's currency
  (`acc-main-currency`), and the type's sentence of an other current account names the main account
  (`acc-type-help`). A second main account, one in another currency, and making the main account of an account
  that rows move money into or out of are refused in the dialog's error line, with the reason. `Growth per year (%)` shows the current month's rate; where it changed from a month on ("Only from
  <Month> on" at the question about the past, §8), a muted line under it names both: `5% a year until October 2026, 8%
  from November 2026.` (`growthText`). It is closed for a new account and open when editing. **`Leave out of net worth`** is a `Check`
  there, for an account that holds money and has a balance (savings, investment, other asset, cash, an other current
  account; not the main account, a card or a loan), with a muted sentence under it that says what it does, another one once it is ticked
  (`acc-outside`). It cannot be unticked while a pocket money row lands in the account: the dialog's error names the
  row. Such an account is not asked "How much goes to …?" after it is made on the Statement. Opened from a place that says what the
  account is (Assets, Debts, a suggestion), the type list holds only the types that belong there. Errors show in the
  dialog. Footer: a ghost `Archive or delete…` on the left when editing, Cancel, Save.
  **Where pocket money lands.** A pocket money row's menu item for its account reads `Lands in…` (never `Paid
  from…`): the same small dialog as for any row's account, listing only the accounts left out of net worth that have
  a balance (`landingAccounts`), with `Nowhere` first and a sentence that says what landing does. With none to
  offer it says where the box is (`no-landing`). The store refuses any other account with a sentence that names it.
  **A virtual account is a part of its savings account.** Under `Already in it` the form says so in muted `text-xs`
  (`pool-open-note`), with what the account has free this month where the screen knows it (`notSetAside`); more than
  that brings an amber sentence (`pool-open-warning`, `role="status"`) and still saves, since a balance can be
  corrected afterwards.
  An account and the row that moves it are made together, never left to be matched up afterwards. A new loan or card
  carries a ticked `Check`, `Add the row that pays it off`, with the row's name under it (`"Car loan – Payment". Each
  payment brings down what is owed.`); one Save makes both in one step, one Undo takes both away, and on the
  Statement the row's dialog opens next for the amount. Unticked, the form of the saved account says `No row pays
  this off yet.` with an outline `xs` button `Add the row that pays it off`; once a row does, the same line reads
  `Paid off by "<row>".` A tracked loan or card needs an amount owed:
  without one Save is refused with the reason (a payment stops at what is owed, so it would count as nothing).
  Opened from the row form, the dialog says `Saving also adds the row "<name>", linked to
  this account.` in place of the box.
  A loan becomes a card and a card a loan with everything it has, and nothing is said about it: no figure changes.
  Any other type the account cannot take is asked of the planner the store writes with (`planAccountChange`), so the
  form and the save never disagree, and is said on the
  spot, right under the name and the type and above the type's help, as a `role="alert"` line in `text-destructive`
  that names what holds it; the select
  is `aria-invalid` and Save is disabled while it shows. The button that adds a missing payment row shows only while
  the type is the stored one. Picking a type with a tracked balance for an account that had none ticks `Track the
  balance month by month in the grid`.
- The goal dialog (`src/features/goals/GoalDialog.tsx`). A goal has two kinds: `Fill an account` (an account or a
  virtual account reaches an amount) and `Pay down a debt` (a card or loan comes down to an amount, zero unless another
  is typed); net worth is a third, set only from its own line. Opened from a line of the Statement it is titled
  `Goal for <line>`, says in one sentence what it does (`Fills Travel to an amount.`) and asks only for the name
  (pre-filled with the line's name), the amount, the target month and notes. Editing (`Edit goal`) asks the same:
  what a goal watches does not change, a different thing is a new goal. Every goal starts on a line today; opened
  without one (`New goal`, no screen does) the dialog asks first for "Kind" as a `Segmented` of the two, with the chosen kind's sentence under it, and "Tracks" as one select
  (accounts and virtual accounts in two option groups for filling, cards and loans for paying down). The amount is
  labelled `Target (<CCY>)`, and `Bring it down to (<CCY>)` for a debt, with the sentence that zero means nothing
  is owed. Footer: a ghost `Delete…` on the left when editing, Cancel, Save.
- Dialogs are shadcn `Dialog`; the confirm step lives inside the dialog, never behind it. Errors appear beside the field
  that caused them, `role="alert"`.
- **The question before a change alters a month that is over** (rule T4; `src/features/past/PastQuestion.tsx`, the
  store's `pastGuard` in `src/store/past.ts`). Every save goes through it: one that changes a figure of a month before
  the current one waits, and a small dialog opens over the dialog it came from (`data-testid="past-question"`). The app's
  dialogs are Base UI, which nests a dialog only inside another one's root, so each `Dialog` registers how deep it sits
  (`DialogLayers` in `src/components/ui/dialog.tsx`) and the deepest open one renders the question inside itself; with
  no dialog open (a field of the rates table, the cash buffer) it stands at the root. Title `This changes months that
  are over` with an (i) (`past.question`), then `Oct 2026 changes:` (the months, `listMonths`), then one line per
  figure, `"Rent", Mar–May 2026: €1,200.00 → €1,300.00` for an amount (runs of months with the same before and after,
  `nothing` where there was none) and `"Savings" at the end of May 2026: €9,000.00 → €8,700.00` for a balance, at most
  eight, then `and 3 more`. Footer: `Cancel` (`outline`, and Escape), `Only from <Month> on` (`outline`, only where the
  save has a version that leaves the past alone: an investment's growth), `Save anyway`. Cancel goes back to the dialog
  with what was typed and no message (`saveError` in `src/app/saveError.ts` says nothing for it); a field without a
  dialog shows what is stored again. Ticks, real balances, something new, deleting and restoring never ask.
- **Which is your main account?** (rule B9; `src/features/main/MainAccountQuestion.tsx`, `setMainAccount` and
  `mainAccountChoice` in `src/store/mainAccount.ts`): once, at the app's root, after the app has put a household from
  before the rule right and marked it to be asked (`Household.askMainAccount`). A small dialog (`sm:max-w-md`,
  `data-testid="main-account-question"`): the title with an (i) (`statement.mainAccountQuestion`), a sentence that
  the month's money now runs through one account in the household's currency and the others keep a balance of their
  own, a `Segmented` "Main account" of the open current accounts in that currency on the upgrade's pick, then a muted
  line per account in another currency (`"Dollar account" is in USD: it keeps its own balance, and its worth moves
  with the rate.`) and `Net worth stays as it was` (`, but for what the rate does` where there is one). Footer: `Save`.
  With one account in the household's currency the title is `One main account`, the choice is a line naming it and
  the button `OK`; with none, a line says the month's money stays on the line "Main account" until one is added.
  Closing it keeps the upgrade's pick. The figures are right before it is answered, so it never blocks a screen.
- Removing anything goes through one `RemoveDialog` (`src/features/remove/RemoveDialog.tsx`), reached from a row's
  menu ("Archive or delete…"), the People & things list, the account, virtual account and goal dialogs' footers
  ("Archive or delete…", "Delete…"), the schedules list, the cell editor's "All occurrences" and the Categories card.
  Title `<Kind> "<name>"`, then an Archive section (a `MonthField` "Archive from" with an (i), what changes from that
  month, "Earlier months stay exactly as they are") and a Delete section ("Deleting removes", with a last line
  `2 of these months are over (Sept–Oct 2026): they change too` where the delete reaches into months before the
  current one, "Also changes", a note,
  and blockers in a destructive `Alert` "Resolve these first" that says where to fix each). Amounts in months that
  are over forbid nothing: the list says which months change and the choice is the reader's. An archive can start in
  any month from the household's first; one before that is refused beside the field. It opens on the month on screen:
  a screen that shows one month (the Statement) hands it to the dialog (`month`), and to every other dialog that says
  "from <month> on" ("Comes out of…"); the Grid and Household show no single month and offer the current one.
  An archived row has no line in the months before its first amount (`Its empty line before Dec 2026 goes too`). Footer: Cancel, `Archive from
  <month>` (`outline`), `Delete` (`destructive`, disabled with blockers). The words and the write come from the same scan
  (`describeRemoval` and `planRemoval`/`planArchive` in `src/store/impact.ts`), so they cannot disagree, and every
  removal is one undoable commit ("You can undo this right after"). Archived things are listed with Restore under
  Household: Archived rows, and an Archived line in Accounts, Virtual accounts and People & things. The Archive
  section ends with "Restore any time under Household: restoring puts back what is listed here", and that is what
  Restore does (`planRestore`): one press, no dialog, answered by the floating message below.
- **Cheap while setting up.** While a household is being set up (`Household.setupOpen`, the guided setup of §7), removing
  is one click: the entry in the row menu, the category menu and the account and virtual account dialogs opened from
  the Statement reads `Delete` instead of `Archive or delete…` / `Remove…` and deletes at once, with no dialog
  (`removeIfFree` in `src/store/remove.ts`). It does so only when nothing but the thing itself goes: when rows would
  change, something stands in the way, a goal watches it, or a month that is over holds its
  amounts, the remove dialog opens as always and says what. A household that starts in the current month has no
  month that is over, so its deletes stay one click. After `Done`, and for every household set up before, removing is the dialog again.
  A one-click delete is answered by the floating message.
- **The floating message** (`UndoNotice` in `src/components/UndoNotice.tsx`, with `useUndoNotice`) is the one thing
  that floats. It answers the two actions that happen at one press with no dialog and reach further than the thing
  pressed: a one-click delete (`Deleted "<name>".`) and a restore (`Restored "<name>": <what came back>. <What
  stayed.>`, the sentence from `restoredText`). A small bordered card (`bg-card`, `shadow-md`, `role="status"`, at
  most 40rem wide, the text wraps) fixed at the foot of the window, above the bottom tabs on a phone, with an `xs
  outline` `Undo` and a ghost `×`. It floats because what it speaks of can be anywhere on a long page, and it goes
  away with the next change, so its `Undo` always takes back that action. The Statement, the Grid and Household
  show it; nothing else gets one: an action with a dialog has said what it does before it is pressed.
- Help is one mechanism: `InfoTip` (`src/components/InfoTip.tsx`), a 16 px (i) in `text-muted-foreground/70` (24 px
  where the pointer is a finger) that opens a `w-64 text-xs` popover on hover after 150 ms and on tap, and closes when
  the mouse leaves, on Escape or on a click outside. Its accessible name is `About <title>`. It is a sibling of the thing
  it explains, never inside a `<label>`, `<button>`, `<legend>` text or menu item (in Playwright, a field with a tip is
  found with `getByLabel(name, { exact: true })`, since the (i)'s name contains the field's): `TipLabel` pairs a form label with one,
  `Island`, `StatTile` and the grid's `derivedRow` take a `help` key, the grid's row label puts
  it between the name and the row menu. Where it goes: section titles, every total and balance the app works out,
  automatic and following rows, stat labels, the cell editor's "Repeats", "How sure", "Comes out of", its rate line and its deductions block, a row's currency, who a row belongs to, what it is deducted from and its share of a followed row, the `in EUR` balance line, the Statement's progress line, its two halves, its Set aside group, its main account line, Net worth, Free and "Per person", the
  household settings, "Track the balance", the Archived list, Goals and the schedules' status column.
- Every text lives in `src/app/help.ts`: `HELP[key] = { title, text }`, keys `area.name`, titles up to 40 characters,
  texts two or three plain sentences up to 360 characters in the app's own words (virtual accounts, people & things,
  schedules, automatic). `balanceHelp(type)` picks the balance text for an account. Texts that belong to a model enum
  (section blurbs, account types, entity kinds, goal kinds, the rules) stay in `src/model/templates.ts`.
- `MarksLegend` ("Colours and marks", an `xs ghost` button among the quiet tools at the right of the Statement and Grid
  toolbars; its popover opens from its right edge) is the legend:
  the six hue dots with their kinds of money, then the marks with a sample each: estimate, certain, done, this month's
  red and amber dots, the negative spending number when that setting is on, the amber draw, the dotted entered balance,
  the grey month that is over, the category band, the repeat symbol, the crossed circle, the link, and, while
  payments are planned by day, the day after a line's name. It ends with a ghost `xs` "More in the Guide" that opens the Guide's
  Marks & keyboard topic (`#guide-marks`). The welcome screen's quiet links carry "How it works" for the same page.

## 9. Loading, errors, empty

- Loading is nothing (the store is local; `useLiveQuery` resolves within a frame), never a spinner.
- An action that failed shows a `role="alert"` line in `text-destructive` in the page header's toolbar or beside the
  control; an engine warning is `text-amber-700`. Data-screen outcomes use the `Alert` block. Nothing floats, with
  one exception: the floating message after a one-click delete or a restore (`UndoNotice`, §8).
- Empty states are one muted sentence that says what to do (`Nothing to transfer.`, `Add a savings account first; virtual
  accounts live inside one.`).
- **The welcome screen's ways in** (`src/features/home/HomeScreen.tsx`): under "Welcome to Casa Papel" and the question
  `How do you want to start?` stand three cards of one size and one weight (`sm:grid-cols-3`, one column on a phone;
  `rounded-lg border p-3`), each named after the person's situation with a sentence or two and one outline button at
  its foot: `Someone invited me` → `I have an invite`, `We already use Casa Papel` → `Sign in`, `Only on this device` →
  `Start on this device`. No button is the lime one: nobody is steered to a path that is not theirs. The quiet links
  (demo, "How it works", "Import a file") stay below. Where there is no choice of three (the demo sandbox, a build
  without sync) the screen keeps its list with one lime button.
- The welcome screen reports an import or the account dialog's outcome in a `role="status"` line under its header, and an
  import that could not be read in a `role="alert"` line there.
- **A file picked on the Data screen shows what it would change before anything is changed** (`ImportPanel`, rule T4,
  finding F9; `checkFile` in `src/store/fileCheck.ts`). Under the file's line, two columns (one on a phone), each a
  `region` named by its heading: `Merging it would change here:` and `Replacing everything would change here:`, then
  the lines of the question about the past (§8) over every month of the plan, where a run that reaches the plan's end
  reads `"Rent" from Mar 2026: €1,300.00 → €1,200.00`, then `and n other changes: names, settings, notes or schedules`;
  `Nothing.` (muted) where it would change nothing. The merge's list comes from the merge's own rules run and rolled
  back (`previewMerge`), so it is what the merge does. Then the buttons as before. On an empty device ("Restore this
  file") there is nothing to compare, and no lists.
- An amount that changes in more than two runs of months is one line in these lists: `"To savings", Nov 2026 – Dec
  2027: €20.00 more in each of 14 months`, or `changes in 14 months` where it is not the same in each.

## 10. New-screen checklist

1. Its key, label and lucide icon in `SCREENS` and its place in `RAIL`, as a page or inside the Settings group
   (`src/app/screens.ts`); its line in `App.tsx`'s switch.
2. It opens with `PageHeader` (name, subline, toolbar); every panel is an `Island` (`air` on a reading page), every tag a
   `Chip`, every number `tabular-nums`.
3. Colours only from §5: money through `HUES`, states through the dots and chips, lime for the pressed control alone.
   A chart follows §11: the app's own SVG pieces, a subject's one colour, text in ink, and its figures as a table too.
4. Explanations inline, errors in place, a `help.ts` key for each (i).
5. `npm run typecheck && npm run lint && npx vitest run && npm run build && npm run e2e`, then screenshots at 1440 × 900
   and 390 × 844 compared against the Statement and the Grid; extend this file in the same commit.

## 11. Charts

Charts are drawn by the app itself as plain SVG (`src/components/charts/`): no charting library, so they wear the
design system's own type, hairlines and hues and add nothing to an app that works offline. They stand on the light
ground only (the rail is the one dark surface, and holds none). The rules follow the dataviz method: the form before
the colour, one scale per chart, thin marks, text in ink.

```
Frame      a chart is drawn in real pixels at its measured width (useWidth), never stretched: text stays 10 px, a line 2 px
           left 48 px for the amounts, right 104 px for the lines' names from 640 px of width (12 px below it); frame.ts
Months     every month has a slot of the same width and stands in its middle (scale.ts: monthAxis, xOf, monthAt), so a
           month is at the same x in every chart of a page
Amounts    amountScale: round steps (1, 2, 2.5, 5 x a power of ten), about four of them, always including zero;
           axis text short ("€20K", formatAxis) in text-[10px] tabular-nums muted ink, right-aligned 6 px left of the plot
Grid       horizontal hairlines in the border colour at the steps, solid; no vertical grid, no axis line
Line       2 px, round joins and caps, in its subject's colour; the past solid, the plan dotted (dash 1 5)
Now        an upright hairline in muted-foreground/60 at the current month, "now" above it
Pointer    an upright hairline in foreground/50 at the pointed month, a 4 px dot ringed 2 px in the card ground on every line
Tip        a popover-ground box beside the pointer (on the side with room): the month, then per line a 12 px stroke of
           its colour, the amount in semibold tabular figures, its name in muted ink, and the change beneath in text-[11px]
```

- **Colour is identity, and is never alone.** A subject has one colour in every chart: net worth `--worth`, income
  `--income`, expenses `--expense` (the hues they have everywhere), accounts `--trend-accounts` (sky-600) and debts
  `--trend-debts` (amber-600). The five were checked together with the dataviz validator, every pair against every
  other, on white: lightness, chroma, contrast and the normal-vision floor pass; the pair income and expenses sits in
  the band that needs a second cue under red-green colour-blindness, which is why every line is named at its right
  end and the tiles carry the same swatch. Text in a chart is ink; the mark beside it carries the colour.
- **Labels are sparing.** A line is named once, at its end (11 px, a 12 px stroke of its colour before it); names that
  would overlap are moved apart around the place they share and joined to their line by a short hairline
  (`spreadLabels`). Below 640 px there is no room for names, and the tiles are the legend. No number stands on a
  point: the axis says the size, the pointer the exact amount.
- **Months under the axis** thin out by themselves so that labels stand at least 56 px apart: every month, every
  second, quarters, half years, then years (`monthTicks`), counted from January so the labels fall on the same months
  whatever month the range starts in. The first label and every January say the year (`Jan 2027`); an axis of years
  says nothing else (`2028`).
- **The pointer finds a month, not a mark.** Anywhere over the plot it snaps to the nearest month. A chart is one stop
  for the Tab key (`role="group"` with a sentence that says what it shows; the drawing itself is `aria-hidden`): Left,
  Right, Home and End move along the months, Escape lets go, and leaving the chart lets go too. The tip is a
  `role="status"`, so a screen reader hears the month it lands on. On touch a tap points and stays.
- **One shell for every chart** (`Plot.tsx`): the measured width, the pointer, the keyboard and the tip. The month
  pointed at is the page's, so every chart marks it with its hairline; only the chart the pointer or the focus is in
  shows the tip.
- **Bars** (`barPath`, `barWidth` in `scale.ts`): at most 24 px wide, with air beside them (the slot less 30 %, at
  most 6 px), rounded 4 px at the end that says the amount and square at the line they grow from, upwards or
  downwards. A bar may stand for a year: it is centred over that year's months.
- **Change bars** (`DeltaBars.tsx`): how a subject moved from the point before. One row per subject, 64 px high and
  10 px apart, each on its own scale (a change in net worth and a change in expenses differ tenfold; on one scale the
  smaller would be flat), in one drawing with one axis of months under the last row. A row is named at its top left
  (an 8 px square of its colour, the name in 11 px ink); its scale shows its two ends at the left and a
  `muted-foreground/50` line at zero; a subject that did not move says `· no change` after its name and shows no
  scale. Bars of the past are at 0.9 opacity, bars of the plan at 0.4, the bar pointed at at 1.
- **Stacked columns** (`StackedColumns.tsx`): one subject as its parts. A column per month, or per year, stacked
  from the parts in the order given, so its height is the subject's total; a part that is owed (the debts under net
  worth) is stacked downwards from zero. 2 px of the ground show between two parts (no stroke around a part: that
  would be ink that is no data), and only the part that ends the stack is rounded. Columns of the past are at 0.95
  opacity, columns of the plan at 0.5, the column pointed at at 1. `across` draws a 2 px line with 3 px ringed dots
  over the columns for a total that is not their height: net worth. **The parts wear the breakdown colours**
  `--part-1` to `--part-6` (the dataviz reference palette's first six: blue, orange, aqua, yellow, magenta, green),
  given out in the order of the stack and never repeated; what is left is `--part-other`, a grey, named "Other".
  Neighbours in a stack pass the validator on white (9.1 at worst under colour-blindness); aqua, yellow and magenta
  are under 3:1 against white, which the legend and the tip make up for. The **legend** is under the chart, names
  only, in the order of the stack (a 10 px square each, a 12 px stroke for the line across).
- **The amount axis ends on a step, except just below zero:** an amount less than a quarter of a step under it (a
  small debt beneath large savings) gets that room and no step of its own.
- **A target on a line chart** (`ChartTarget`): an amount a line is meant to reach. A 1.5 px dashed line (6 4) in the
  goal's gold across the plot from the month the goal was set, named above its start in 10 px ink (`House: €50,000
  by Jun 2027`; under the line where it runs along the top of the plot); a small gold flag standing on it at the
  month it is due; and a 4.5 px gold dot, ringed in the card ground, on the line itself at the first month it gets
  there. Dashes are the target, dots the plan: the two never read as one. Gold stays the goals' alone (§5).
- **Sparkline** (`Sparkline.tsx`): a subject's months as a 1.5 px line in its colour with no axis, 24 px high and as
  wide as its tile, solid for the past and dotted for the plan. It says the shape only.
- **Trends** (`src/features/trends/TrendsScreen.tsx`, the figures in `src/engine/trends.ts`, the look ahead in
  `src/store/projection.ts`) is the screen the charts were made for: the third tile of the rail. Its toolbar holds
  "Looks ahead" as a `Segmented` (`Plan`, `3 years`, `5 years`, `10 years`); the subline names the household and the
  months in view. A dense island titled with the current month holds **the five tiles** (`TrendTile`,
  `grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2`): a `button aria-pressed` in the tile's look (§7), with a 10 px
  square before the small-caps name (filled in the subject's colour when on, an outline of it when off), the current
  month's figure without cents (`text-lg font-semibold`), the change from the month before as an arrow and an amount
  in muted `text-[11px]` (`no change`, or `–` for the household's first month) and the sparkline. A tile that is on
  has the lime border, the one pressed colour. Its accessible name says all of it in words (`Net worth: €27,965, up
  €2,565 from October 2026`). The island "Amounts" holds the `LineChart` of the subjects that are on, 260 px high;
  with none on it says `Press a tile above to put it on the chart.` Under it the island "Change from the month
  before" holds the `DeltaBars` of the same subjects on the same months; its tip leads with the change and says the
  amount beneath (`€27,965.41 at its end`, `€3,896.00 in the month`). **A range of more than 48 months is drawn by
  year in the bars** (the island is "Change from the year before"): what the year moved for income and expenses,
  what there was at its end for the other three (`byYear`), and a year of which only some months are in view (the
  household's first) is not compared for income and expenses; the lines stay monthly. **With exactly one subject on,
  "Amounts" carries a `ViewToggle` `Total` / `Breakdown`** at the right of its title, with an (i): `Breakdown` shows
  the subject as `StackedColumns` in place of its line. The parts are the Statement's first level under the subject:
  the categories of income and of expenses (the rows where a section has none), every account for accounts, every
  card and loan for debts, and for net worth the main account and the three kinds of assets above zero with the debts
  below it and the net worth line across. The six largest parts over the plan's months keep a name and a colour, in
  the Statement's order, whatever range is in view (`topParts`); the rest is "Other". Its tip says the total, then
  every part from the top of the column down. What is on, how far ahead the page looks and whether the one subject
  is shown as its parts are remembered on the device (`trends.subjects`, `trends.horizon`, `trends.breakdown`).
  **Goals** stand under the tiles when the household has any (`goalMarks.ts`): a small-caps `Goals` with an (i), then
  a chip per goal that is a switch (`button aria-pressed`: the gold `Target` icon, the goal's name, its percentage in
  muted tabular figures; the lime border when on), and under them one line per goal that is on, in the Statement's
  own sentence and colour (`goalStatusLine`). On, a net worth goal is a target on the net worth line (it is off
  while that line is, and turning it on brings the line back); a goal on an account, a virtual account, a card or a
  loan brings that balance as a line of its own in `--trend-balance` (slate-600: ink, told by the name at its end,
  not one more hue) with its target. Net worth goals are on until a chip is pressed; after that the device remembers
  the choice (`trends.goals`). The goals are read over the months in view, so a longer look ahead can show a month
  the plan itself does not reach. A goal in another currency than the household's, or one that cannot be measured,
  keeps its chip and its sentence and is not drawn. With a goal's own line on the chart there is no `Breakdown`.
  **"Figures as a table"** is the last island, folded until its title is pressed (`FiguresTable.tsx`): what "Amounts"
  draws, as a table with a row per month (per year where the columns are by year) and a column per line or part,
  the change from the row before in muted `text-[11px]` under an amount, `· now` and `· plan` after a row's name,
  a sticky head and at most 384 px of height. Every figure a pointer can show is in it, so nothing on the page is
  reachable with a pointer only.

## 12. The Calendar: days and methods

The page was called Payments until v1.12.0 and listed only what leaves. Since income has a day too it is the
**Calendar**; its key in the code and in the address stays `payments`, so no device loses its place.

- **Income on the Calendar.** An income row can say the day it arrives on (`Arrives on`; for the row `Usually
  arrives…`), in the same three places a payment says its day (the item of a month, its schedule, the row), and never
  a method (`isArrivingRow`, `takesDay` in `src/model/payments.ts`). Money taken out of an account says neither. On
  the page income stands in the one list by day, among what leaves: its amount in the income hue with a plus, and no
  method after its name. In the current month income whose day has passed without a tick stands under its own
  heading `Not arrived yet`, after `Overdue` and in the plain muted tone: it is not the household being late. In any
  other month what is not ticked stands under `Open`. A heading sums what leaves, then what arrives with its plus
  (`2 · €2,749.00 · +€500.00`). The line under the month reads `€… to pay · €… done · €… to come in`, then
  `n overdue`, `n not arrived yet`, `n untracked`. "By method" and "By person" are about what leaves. A day stays a
  label (rule W1): it moves no figure.

Everything in this section exists only while the household's switch is on (`Household.payments`). It is the app's one
feature switch; a second one follows the same form.

- **The switch** is a `Check` in "Household settings", `Plan by day and method`, with its (i) beside it
  (`payments.switch`). It is the household's, not the device's: every device shows the same. A screen asks
  `household.payments` and renders nothing of the feature when it is off; nothing is deleted by turning it off. The
  box shows what is stored, so it changes once the save is through.
- **"Payment methods"** is an air `Island` under Household, after "Accounts", in the transfer hue. One line per method,
  as the accounts have them: a zinc `Chip` with the kind in lower case (`direct debit`), the name in `font-medium`,
  then in muted text its note and ` · <owner>` where a person pays with it (either may be missing, and then nothing
  stands there), and a ghost `xs` `Edit` at the right. A method is a label: nothing on the card names an account as
  something it draws on.
  Archived methods stand under the small-caps `Archived` with its (i), muted, each with an outline `xs` `Use again`.
  `Add method` is an outline `xs` button under the list.
- **The first list.** While the household has no method, the card offers one (`starterMethods`): a muted sentence, a
  `Check` per suggestion (`<name> · <kind>`, then ` · <note>` where it has one; all ticked), and a `sm` default
  button `Add n methods` that follows the ticks. They are added in one step, so one Undo takes them back. The list
  is a direct debit, a standing order and a transfer by hand (noted with the main account's name), one method per
  credit card (named after it), and cash.
- **The method's dialog** (`PaymentMethodDialog`, `sm:max-w-md`), in the order a method is thought of: `Name` (the
  one field it needs; `Save` is enabled once it is there), `Kind` (a select; the kind's own sentence stands under it
  in muted `text-xs` and changes with the choice), `Who pays with it` (`Household`, then the adults), `Note
  (optional)` with its (i) (`payments.note`; free text such as "main account", shown after the name wherever the
  method is listed). The description says that it changes no figure. A method can be changed at any time, in use or
  not. The footer's left button says what it will do: `Delete` while nothing uses the method, `Archive` once
  something does. A refusal is said in the dialog.
- **"Paid on" and "Paid with"** are two native selects (`DaySelect`, `MethodSelect` in
  `src/features/payments/PaidFields.tsx`). The day select lists `1st` to `31st`; the method select lists the methods
  that are in use in the card's order, one flat list, each as `<name> · <note>`. The first option of each
  names nothing, and says what then counts: `No day` / `No method` where nothing stands behind it, `Usual: 1st` on an
  item that follows its row, `As scheduled: 5th` on one that follows its schedule. An archived method stays offered
  only where it is still chosen, marked `(archived)`.
- **"Usually paid"** (`UsualPaidFields`) is the row's own day and method, for every month. In the amount's dialog it
  is a `fieldset` under "Comes out of" (single amount) or under the list (itemized): the legend with its (i)
  (`payments.usual`), the two selects side by side with small muted labels (`9rem` for the day, the rest for the
  method; stacked on a phone), then muted `text-xs` lines: where it counts (`For this row, in every month`, and `;
  saved with the amount` once it differs from what is stored), and that a day past the 28th is the last day of a
  shorter month. Nothing is said about what follows from the method, because nothing does. It is saved with the
  amount, as one step. The row menu has the same fields as `Usually paid…`, in a dialog of that name (`sm:max-w-md`,
  the legend for a screen reader only). Nothing puts a row on a card: a credit card as a way of paying is a method
  like any other.
- **A day and a method touch no other field.** "Comes out of" is never set, locked or explained
  by a method; a screen that shows a method beside it shows two separate choices.
- **An item's own day and method** stand on a line of their own inside the item's box, above "Repeats": muted `Paid
  on`, a `h-7 w-36 text-xs` day select, muted `with`, a `h-7 w-52 text-xs` method select; the line wraps on a phone.
  The selects are named for a screen reader after their item (`Paid on, Streaming`). On an item that repeats, a
  change of either brings up the same `Apply the change to` choice as a changed amount.
- **The schedule's dialog** shows `Paid on` and `Paid with` where it showed the account "for your overview" (which
  stays for an income, and while the switch is off); their first options read `The row's usual day: 1st`.
- **The page** (`src/features/payments/PaymentsScreen.tsx`) is the third tile of the rail (`CalendarCheck`)
  while the switch is on; with it off the tile is gone and the page's address opens the Statement (`shownScreen`).
  It is the month's Statement read another way (`buildPayments`), so nothing on it is a figure of its own, and
  nothing on it speaks of an account or of what a card owes: a day and a method are labels. Its header is the
  Statement's: the strip of months above the toolbar, the only way to change the month, both sticky; the toolbar
  holds the month's name, the `past` chip, and one status line with its (i) (`payments.toPay`): `€4,627.00 to pay ·
  €0.00 done · 2 overdue · 12 untracked`, the overdue count in rose.
- **Tracked and untracked.** An amount that leaves is tracked once it has a day or a method. Everything under "Money
  out" is on the page: what is tracked in "By day" and in the sums, what is not in "Untracked" below, outside "to
  pay", "done" and every sum. The page is two columns from 1024 px: the two lists at the left, the sums at the right.
- **"By day"** is an air `Island`. Under it the tracked payments stand under small-caps headings (`text-[10px]
  font-semibold uppercase tracking-wider`), each followed by its count and sum in plain muted text (`2 · €2,749.00`):
  in the current month `Overdue` (rose, the one heading in a colour), `Today, 22 Sun` (foreground), `Coming`; in any
  other month one heading `To pay`; then `No day` (a method and no day), and last `Done`, which is a button with a
  chevron and is folded until pressed. Under a heading the payments go by day, and those of a day keep the
  Statement's order. A heading with nothing under it is not there. A month with nothing under "Money out" says so in
  one muted sentence, and so does a month in which nothing is tracked yet (it points at "Untracked").
- **A payment's line** (`PaymentLine.tsx`) is the Statement's row in another order: `min-h-11 text-sm`, from `md`
  `min-h-8 text-xs`. The tick first (the Statement's `Tick`, 44 px, 28 px from `md`; it is the same tick, saved by the
  same actions), then a 48 px muted day column (the number first, in two digits, then the weekday, so the days stand in one column: `05 Sat`, `25 Wed`; an en dash without a day), the name, and after it in muted
  text the row an item stands in and the method's name (`no method` where a day alone tracks it); then chips: sky
  `by hand` on an open payment that someone has to make, zinc `calculated` on an amount the app works out, each with
  a `title`. No chip says `on card`: the page does not know cards. The amount stands in the Statement's amount
  column, shaded while it is an estimate, muted once done. The name is the line's button, stretched over the line; it
  opens "Payment" and says the whole line: `Robin – Childcare: €380.00, on the 25th, Transfer by hand`. Where there is
  no room beside the name (a phone), the method and the chips wrap onto lines of their own under it.
- **"Untracked"** is a second air `Island` under "By day": its title folds it (the device remembers,
  `casa.payments.fold.untracked`), its (i) is `payments.untracked`, the count and sum stand at the right of the title
  row (`12 · €3,438.00`, also while folded), and one muted sentence says what it is. A line (`UntrackedLine`) has no
  tick and no day: the name, the row an item stands in, `calculated` where it applies, and the amount in the amount
  column of the list above. The whole line is one button (`Track Groceries: €700.00`) that opens "Payment"; the
  outline `xs` `Track…` before the amount is what that button looks like (`aria-hidden`, muted until the line is
  hovered), not a second stop. The island is not there while a sum is pressed: nothing untracked is in any sum.
- **"Payment"** (`PaymentDialog.tsx`, `sm:max-w-md`) is the day and the method of one amount. The description names
  it (`Subscriptions: Music`); the first line is its amount and month with an outline `xs` `Amount…` at the right,
  which opens the amount's dialog in its place. Then `Paid on` and `Paid with` side by side (`9rem`, the rest;
  stacked on a phone), then muted `text-xs` lines: how far it counts, that a day past the 28th is the last day of a
  shorter month, and, while neither a day nor a method would count, that the amount is then untracked.
  Where the amount stands in more than one place, `Counts for` (a `Segmented`) stands above the fields: `This and
  following months` / `Only this month` for an item its schedule posted, `This row, every month` / `Only this month`
  for a month that is one item of its own. A row's one amount has only the row, one item of several only itself, and
  then the sentence says so with no choice. The fields show what the chosen place holds; their first option is what
  counts when it holds nothing (`No day`, `Usual: 1st`, `As scheduled: 5th`, `The row's usual day: 1st`), so
  choosing it never promises "no day" where a schedule or the row would still say one. The dialog opens on the item
  where the item already says something of its own, else on the widest place. `Save` writes a day and a method and
  nothing else, and never asks about months that are over.
- **The sums** (`PaymentTotals.tsx`) are two air islands whose titles fold them (the device remembers:
  `casa.payments.fold.*`): "By method" in the transfer hue, and "By person" (left out while everything is the
  household's). A person is who pays the amount by rule W2: whoever "Paid by" names, else the person the method
  belongs to. Beside the lists from 1024 px; above them below that, side by side from 640 px. They are over what is
  tracked. A method is one line: its name, in muted text its note and whose it is (as on the methods card), then
  muted `€2,369.00 open` once part of it is ticked (`all done` once all of it is; nothing while none is), then the
  sum. `No method`, what a day alone tracks, comes last. A person's line is the same without the note. While nothing
  is tracked there are no sums, and the lists take the whole width.
- **A sum is a switch** (`button aria-pressed`, 44 px tall on a phone, 28 px from `md`): pressed, "By day" shows only
  its payments, the sum sits on `bg-muted` inside a 2 px lime border (the pressed colour, as on a Trends tile), and
  the list's title row says `Only <sum>` with an outline `xs` `Show all`. Pressed again, or another month chosen,
  the whole list is back. Its accessible name says what it is and what it comes to (`Standing order: €4,019.00, 2
  payments, €2,369.00 not done yet`).
- **No methods yet:** "By day" opens with one muted line and an outline `xs` button to Household, where they are added.
- **The keyboard.** The two lists come before the sums in the page's own order, which is the order they are read in
  from 1024 px (below that the sums are moved above them with `max-lg:order-first`). A tracked line is two stops,
  its tick and its name; an untracked line and a sum are one each. A ticked line moves under another heading: the
  focus then goes to the tick of the line that stood after it (before it, at the end of the list), so Space, Tab,
  Space works down the list. After "Payment" is saved the line may stand under another heading or in the other list:
  the focus stays in the list it was in, on the line itself while it is still there, else on the one that stood
  after it, so Enter, pick, Enter works down "Untracked". The page holds the focus there for a moment after the save
  (`keepFocus`: the closing dialog would otherwise hand it to whatever had it before the line), and lets go at the
  first key or press. A dialog closed without saving gives the focus back to its line.
- **From the Statement.** A line's day there (§7) opens this page on the Statement's month, scrolled to the payment
  (for a row with several items: all of them), which is marked for two and a half seconds the way the Statement
  marks a line it jumped to: `bg-muted ring-2 ring-inset ring-ring`, never the lime. A marked payment that is done
  unfolds "Done". The next visit opens on the current month again.

## 13. Languages

Every text the app shows comes from a catalogue in `src/i18n/`, read through one handle: `txt.statement.parts.paid`,
`txt.errors.archived(name)`. There is no translation library.

- **One catalogue per language, in parts.** `src/i18n/en/` is the source, one file per area: the words many screens
  share (`common`), the model's tables (`model`), names the app writes into a household (`names`), what the
  calculation and the store say (`statement`, `engine`, `errors`, `store`, `impact`), the app's own tables (`app`,
  `help`, `guide`), and one part per folder of `src/features` and for `src/components`. Inside a part the texts of
  one file stand together (`txt.grid.cell`, `txt.household.pools`); a component reads its own through
  `const T = txt.<part>.<file>`. Another language's catalogue is typed against the English one, so a text that is
  missing there is a type error and never a blank on the screen.
- **A text is a plain string, or a small function** where a name, a number or a month goes in. A sentence is never
  put together from fragments outside the catalogue: the function gets the names, the counts and the formatted
  amounts and months, and words the whole sentence, so each language can order it its own way. What decides the
  wording (one or many, with or without a target month) is handed in as it is, and the catalogue decides.
- **A sentence with something set apart in it** (a name in bold) is a function that returns its parts in order;
  `sentence()` from `src/lib/sentence.ts` makes one node of them: `sentence(T.signedInAs(<strong>{email}</strong>))`.
- **No text is written where it is used**: not in a component, not in a thrown error, not in a table. An error stays
  a sentence, made where it is thrown: `throw new Error(txt.errors.rowNotFound)`. Two guards keep it so: the lint
  rule `react/jsx-no-literals` (signs such as "·" and "=" are allowed, words are not) and
  `tests/i18n/guard.test.ts`, which fails on an error thrown with a sentence of its own.
- **Tables keep their names.** `HELP`, `GUIDE`, `SCREENS`, `SECTION_INFO`, `ACCOUNT_TYPE_INFO` and the like are built
  from the catalogue when the app starts, so the code that reads them does not know about languages.
- **One language per page load.** It is read once (`lang` in `src/i18n/index.ts`), before any of those tables is
  built; the calculation and the store read the same catalogue as the screens, so no function takes a language.
- **A label in lower case** goes through `lower()`, which uses the language's own rule.
- **Nothing finds an element by its words.** Code that has to tell one control from another uses an attribute
  (`data-info` on every (i)), never the text of a label.
- **Names the household typed are never translated or changed**, and nothing is glued to them: a name stands in
  quotes or at the start of a phrase ("Sam – Salary").
- **Numbers, amounts and date order** follow the household's "Number format", not the language. **The names of
  months and weekdays are words, and words follow the device's language**: every date with a name in it goes through
  `formatDate()` (`src/i18n/index.ts`; `formatMonth`, `weekdayOf` and the rest call it), which takes the order, the
  digits and the signs from the household's format and the names from the page's language. A household whose format
  is in the page's language is written exactly as its format says ("Sept" for en-IE). A date that belongs to no
  household (the last export, the last sync) uses `deviceLocale()`.
- **The tests run in English**: the unit tests have no browser to ask, and the browser tests pin `en-US`
  (`playwright.config.ts`). A test that needs another language loads the app's modules anew with the choice in a
  stand-in for the device's storage (`tests/i18n/turkishDevice.test.ts`).

### The languages and the device's choice

The app speaks English (`src/i18n/en/`) and Turkish (`src/i18n/tr/`). The language belongs to the device, never to
the household: it is kept beside the other things a device remembers (`casa.lang`), is not synced, and takes no
schema step.

- **A device starts in its browser's own language** where the app speaks it (the browser's first language counts,
  not the ones after it), else in English. What was chosen on the device wins over the browser.
- **The choice is `LanguageChoice`** (`src/components/LanguageChoice.tsx`): a segmented control whose options always
  read "English" and "Türkçe", each in its own words whatever the page speaks, so it is found by someone who reads
  neither. It stands in two places: at the right end of the welcome screen's header, and under Settings → Data in an
  island "Language", whose description says that it holds for this device only and that names and the number
  format stay. Choosing stores the language (`chooseLanguage()`) and loads the page again; other open tabs keep
  theirs until they are reloaded.
- **The page says its language**: `<html lang>` is set when the app starts, so capitals, hyphenation and a screen
  reader follow it.
- **The Guide is written per language** (`guide.ts` in each catalogue): the same topics, paragraphs and steps, and
  every label it quotes is the control's real text in that language. `tests/i18n/turkish.test.ts` fails on a quoted
  label that is still the English one.
- **The demo household is the same household in every language**: `buildDemoTables()` takes its names and its
  number format from the catalogue's `demo` part, and its ids, amounts and dates from the code. The people and the
  dog keep their names; things, accounts, rows and items are named the way the app names them in that language
  ("Daire – Kira", "Seyahat – Ayrılan"), so the Guide's examples are what the sandbox shows.
- **The app's name and description on a phone's home screen** (the manifest, `index.html`) are one file per build
  and stay English.

### Names the app writes, in two languages

A household can be shared by an English and a Turkish device, so a name the app wrote itself has to be known
whichever device wrote it. Nothing is stored for this; a name is compared.

- **A name is written in the language of the device that makes the thing**, once, and is never renamed afterwards:
  the usual categories, a suggested row ("Sam – Maaş"), a row the app names after its account ("Tatil – Ayrılan"),
  an estimate's row, the starter payment methods, "Ben" and "Hanemiz".
- **Two names are the same name by `sameText()`**, which folds case by one rule for both languages (I, İ, ı and i
  are one letter). Never compare names with `toLowerCase()`.
- **A name of the app's own is found in either language** with `inEveryLanguage()`: `isUsualCategory(name, key)`
  for a template's category (templates carry a category key, not a name), `isEstimateRowName()`, the starter
  methods, a row named like its source on the Statement. A category the household renamed drops out, as before.

### Turkish wording

- **Address is "sen"**: "Haneni kur", "Bir hesap seç".
- **A name the household typed takes no ending.** It stands in quotes with a generic noun that takes the ending
  (`"Tatil" sanal hesabı`, `"Birikim" hesabından`), after a colon ("Kaldır: Araba"), or first, before a dash
  ("Tatil – Ayrılan"). The same holds for a month: "Kasım 2026 ayından itibaren", "Kasım 2026 ve sonrası", never
  "Kasım 2026'dan".
- **No plural after a number** ("3 satır", "2 düzenli kalem"), and one form of the verb for one or several things.
- **A kind word that arrives in lower case or as a key** (a section, "savings account") is worded inside the Turkish
  catalogue, which maps it; the screen does not know.
- **The two words typed before data is wiped** ("KALDIR", "YOK ET") hold only letters a Turkish and an English
  keyboard both have, because they are compared letter for letter.
- **The core words are fixed** (his choices of 27 November 2026). A text uses these and no other word for the same
  thing; a new core word is proposed to him before it is used in many places.

| English | Turkish |
|---|---|
| Statement · Grid · Calendar · Trends | Bilanço · Tablo · Takvim · Grafikler |
| Arrives on · Usually arrives · Not arrived yet | Geliş günü · Olağan geliş · Henüz gelmedi |
| Household · Data · Guide · Settings | Hane · Veriler · Kılavuz · Ayarlar |
| Income · Expenses · Transfers | Gelir · Giderler · Transferler |
| Money in · Money out · From accounts | Giren para · Çıkan para · Hesaplardan |
| From what is left · Leftover · the rest | Geriye kalandan · Arta kalan · geriye kalan |
| Kept in account · Not in the plan | Hesapta kalan · Plan dışı |
| Balances · Net worth · Assets · Debts | Bakiyeler · Net varlık · Varlıklar · Borçlar |
| Set aside · Not set aside · Free | Ayrılan · Ayrılmamış · Serbest |
| Main account · Current account | Ana hesap · Vadesiz hesap |
| Savings account · Investment account | Birikim hesabı · Yatırım hesabı |
| Credit card · Loan · Other asset · Cash | Kredi kartı · Kredi · Diğer varlık · Nakit |
| Virtual account · Top up | Sanal hesap · Takviye et |
| Row · Category · Item | Satır · Kategori · Kalem |
| Estimate · Certain · Done | Tahmin · Kesin · Tamam |
| Not broken down yet | Henüz dağıtılmadı |
| Rule · Goal · Pocket money | Kural · Hedef · Harçlık |
| Comes out of · Goes into · Lands in | Nereden çıkar · Nereye gider · Nereye yatar |
| Pays off · Belongs to | Neyi öder · Kime ait |
| Schedules · Repeats | Düzenli kalemler · Tekrarlar |
| Only this month · This and following months | Yalnızca bu ay · Bu ay ve sonrası |
| All months, past included · Every month | Tüm aylar, geçmiş dahil · Her ay |
| past · calculated · automatic | geçmiş · hesaplanan · otomatik |
| Paid on · Paid with · Usually paid | Ödeme günü · Ödeme yöntemi · Olağan ödeme |
| Payment methods | Ödeme yöntemleri |
| Untracked · Overdue · To pay | Takip edilmeyen · Gecikmiş · Ödenecek |
| Direct debit · Standing order | Otomatik ödeme · Düzenli transfer |
| Save · Cancel · Add · Edit · Delete | Kaydet · İptal · Ekle · Düzenle · Sil |
| Archive · Restore · Undo | Arşivle · Geri getir · Geri al |
| Real balance · a card's statement | Gerçek bakiye · Ekstre |
| People & things | Kişiler ve diğerleri |
| Currency rates · ECB | Döviz kurları · AMB (Avrupa Merkez Bankası) |
| Cloud sync · Recovery code | Bulut eşitleme · Kurtarma kodu |
| Leave out of net worth · Not in net worth | Net varlığın dışında tut · Net varlıkta değil |

`tests/i18n/turkish.test.ts` holds the Turkish catalogue to this: the same texts as the English one, the rules of
the (i) texts (360 characters), no sentence left in English, and the core words.

## 14. The version and "What's new"

- **One list** (`src/app/releases.ts`): `RELEASES`, newest first, each a version (`1.10.0`) and the day it went live;
  `APP_VERSION` is the first. Shown as `v1.10.0` (`versionLabel`). A new feature raises the middle number, a smaller
  change or a fix the last. The words are in the catalogue (`src/i18n/<lang>/releases.ts`, `notes` keyed by
  version): a title of at most 40 characters and two to five short sentences, written for the people who use the app
  (what they can do now, the controls by the names the screens give them), never a commit log.
  `tests/app/releases.test.ts` holds it together: `package.json` and the lock file say `APP_VERSION`, the list runs
  from the newest to the oldest, and every release has its words in both languages and no words are without a release.
- **A change someone would notice adds its release in the same commit**: the list, both catalogues, `package.json`
  and the lock file. A change nobody sees (tests, docs, a refactor) gets no number.
- **The version on screen** (`src/components/VersionMark.tsx`): a quiet `text-[10px] font-medium tabular-nums` button,
  named `Version v1.10.1: what's new`, muted, ink on hover. It stands in the top right corner of every screen, on a
  computer and on a phone alike: at the right end of the page header's title row (`PageHeader`), level with the
  screen's name. One place, so nobody has to know which device shows it where. (v1.10.0 had it at the foot of the
  rail and, on a phone, under the Settings pages.)
- **The dot**: a 6 px lime disc after the version while this device last opened the list on an older version
  (`version.seen` in the device's prefs; `hasUnseenVersion`). Opening the list clears it. A device that never opened
  the list is told nothing: it remembers the version it runs, so a new household starts without a dot and sees one
  after the next update.
- **The dialog** (`src/features/releases/WhatsNewDialog.tsx`, `sm:max-w-lg`): `What's new` over one muted sentence,
  then the releases as an ordered list: a `text-xs` muted line with the version in ink, the day in the page's
  language (`1 Dec 2026`) and an emerald chip `this version` on the one the device runs; the title (`h3 text-sm
  font-semibold`); the lines as a `text-xs` muted bulleted list. No footer: the close button and Escape close it.
