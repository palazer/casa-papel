/**
 * "What's new" (DESIGN.md §14): the words for the version on screen and for each release. `src/app/releases.ts` holds
 * what does not change with the language: the versions, in order, and their dates. A release is a title and two to
 * five short lines, written for the people who use the app: what they can do now, in the names the screens use.
 */
export const releases = {
  title: 'What\'s new',
  lead: 'What each version of Casa Papel added, the newest first.',
  /** The version's button, as a screen reader names it. */
  open: (version: string) => `Version ${version}: what's new`,
  updated: 'Updated since you last looked',
  thisVersion: 'this version',
  notes: {
    '1.16.0': {
      title: 'One-time rows',
      items: [
        'A row for something you pay once can stand in its month alone: open its amount, pick "Only this month" and untick "Show this row in the other months too".',
        'To bring it back, tick the box again, or use "Restore" under Household → "Archived rows".',
        '"Archive or delete…" on the Statement now starts at the month on screen, not at today\'s. So does "Comes out of…" in a row\'s menu.',
        'An archived row no longer leaves an empty line in the months before its first amount.',
      ],
    },
    '1.15.0': {
      title: 'Drag lines into order',
      items: [
        'Rows, categories, accounts and virtual accounts are put in order by dragging. Point at a line and take the dots at its left; on a phone, hold the line for a moment, then drag.',
        'A row dropped in another category belongs to it from then on, in every month. "Undo" takes it back.',
        'Rows move in the Grid too, and categories under Household → "Categories".',
        'Pocket money can stand anywhere in "From what is left"; until now it was always first.',
        'This replaces "Move up" and "Move down" in the "…" menus. With the keyboard, the Up and Down keys move the line whose dots have the focus.',
      ],
    },
    '1.14.0': {
      title: 'Who pays what',
      items: [
        'A row under "Money out" can say who pays it: row menu → "Paid by…", or "Paid by" in the row\'s dialog. One amount of a month can name someone else.',
        'It is a mark: no figure changes. Where nothing is said, the person a payment method belongs to counts.',
        'The Statement line then says "Sam pays", and "Per person" gains "Pays" and "Left after paying".',
        'The Calendar\'s sums "By person" follow the same answer.',
      ],
    },
    '1.13.0': {
      title: 'Installments',
      items: [
        'Something paid in installments is added in one step: Statement → "Debts and net worth" → "Add installments".',
        'Type any two of the payment, the number of payments and the total, and the month of the first payment. The payments are filled in for every month until the last one.',
        'Plans stand under "Installments" inside "Debts", each with how many payments are left.',
        'A loan or a plan that is paid off asks on its line: "Take it off the list" or "Keep".',
      ],
    },
    '1.12.0': {
      title: 'The Calendar, with income',
      items: [
        'Payments is now the "Calendar": one list of the month by day, with what arrives beside what leaves.',
        'An income can say the day it arrives on: "Arrives on" in its dialog, or "Usually arrives…" in the row menu.',
        'Income stands in the list with a plus and its own tick. Past its day and not ticked, it is under "Not arrived yet".',
        'The line under the month also counts what is still to come in. The switch is called "Plan by day and method".',
      ],
    },
    '1.11.0': {
      title: 'Three ways to start',
      items: [
        'The welcome screen offers three ways in, side by side and none before the others: "Someone invited me", "We already use Casa Papel" and "Only on this device".',
        'On Payments the day reads number first, then the weekday, so the days stand in one column: "05 Sat", "14 Mon".',
      ],
    },
    '1.10.1': {
      title: 'The version, top right',
      items: [
        'The version stands in the top right corner of every screen, on a computer and on a phone alike.',
        'It is no longer at the foot of the rail or under the Settings pages.',
      ],
    },
    '1.10.0': {
      title: 'The version, and what is new',
      items: [
        'The app says which version it is: at the foot of the rail on a computer, under the Settings pages on a phone.',
        'Press the version for this list: what each version added, the newest first.',
        'A dot beside the version says the app has updated itself since you last looked.',
      ],
    },
    '1.9.0': {
      title: 'Certain unless you say estimate',
      items: [
        'Every new row is certain. Tag the ones you only guess: "Estimate" under "How sure", or "Treat new values as estimates" in the row menu.',
        'On something that repeats, a new "How sure" asks "Only this month" or "This and following months", and the months after keep it.',
        'A tick remembers how sure an amount was: taken off, the amount is as it was.',
        'Rows that were estimates only because that was the default became certain from the current month on.',
      ],
    },
    '1.8.1': {
      title: 'One month across screens',
      items: [
        'The Statement and Payments stay on the month you picked when you switch between them.',
        '"Open in the Statement" in the Grid sets that month too.',
      ],
    },
    '1.8.0': {
      title: 'Turkish',
      items: [
        'The whole app speaks Turkish as well as English: every screen, the Guide and the demo household.',
        'The language is chosen per device, on the welcome screen and under Data.',
      ],
    },
    '1.7.0': {
      title: 'Credit cards are debts',
      items: [
        'A credit card is a debt, like a loan: its payment brings down what is owed.',
        'What you buy with a card is an expense like any other; "Paid with" says it was the card.',
        'Once a month, type what the statement says is owed; until then the card says "not checked against the statement".',
      ],
    },
    '1.6.0': {
      title: 'Payments',
      items: [
        'A new page, switched on under Household with "Plan payments by day and method": everything that leaves in a month, day by day.',
        'Payment methods, and "Paid on" and "Paid with" on every amount; "Usually paid…" for a whole row.',
        'In the current month what is overdue stands first, then today, then what is coming; a tick there is the Statement\'s tick.',
        'A day and a method are labels: they move no figure.',
      ],
    },
    '1.5.0': {
      title: 'Trends',
      items: [
        'A page of charts: net worth, income, expenses, accounts and debts over the months.',
        'The plan is dotted beside what happened, and goals stand on the chart.',
        'The charts can look 3, 5 or 10 years past the plan.',
      ],
    },
    '1.4.0': {
      title: 'One main account',
      items: [
        'One main account pays the month; other current accounts have a balance of their own.',
        'A change that reaches into a month that is over asks first and names the months.',
        'An investment\'s growth can change from a month on.',
      ],
    },
    '1.3.0': {
      title: 'Currencies',
      items: [
        'Fifteen currencies, with official rates kept up to date and a forecast for the months to come.',
        'A conversion you record is kept as it was: the amount in both currencies and the rate.',
        'A virtual account is kept in its savings account\'s currency.',
      ],
    },
    '1.2.0': {
      title: 'No month is closed',
      items: [
        'Months are no longer closed: one that is over says "past" and can still be changed.',
        '"Balances…" asks what every account really held, and can count the whole month as done.',
        'A strip of months at the top of the Statement is the place to change the month.',
        '"This and following months" wherever an amount counts from a month on; it replaces what later months held.',
      ],
    },
    '1.1.0': {
      title: 'Accounts in order',
      items: [
        'Assets stand under headings by kind, and cash is an asset of its own.',
        'An expense can come out of any account: "Comes out of".',
        'Amount fields take sums: type "1200+150-30".',
        '"Leave out of net worth" for an account, and "Lands in" for pocket money.',
      ],
    },
    '1.0.0': {
      title: 'The Statement',
      items: [
        'The Statement is the first screen: one month with money in beside money out, and what you have beside what you owe.',
        'A new household is set up on the page itself, step by step, with suggestions for the usual rows.',
        'Every row has one dialog: its amount, how sure it is and how it repeats.',
      ],
    },
  },
}
