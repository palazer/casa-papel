/** Installment plans: the form that adds one (`InstallmentDialog`), and what a plan says about itself elsewhere. */
export const installments = {
  title: 'Installments',
  intro: 'Something you pay off in equal monthly payments. What is still owed stands under "Debts", and each payment is an expense of its month until the last one.',
  what: 'What',
  whatExample: 'e.g. Sofa',
  eachPayment: (currency: string) => `Each payment (${currency})`,
  payments: 'Payments',
  total: (currency: string) => `Total (${currency})`,
  twoGiveTheThird: 'Fill in any two of these; the third is worked out.',
  firstPaymentIn: 'First payment in',
  mayBeOver: 'It may be a month that is over: the payments before the current month count as paid.',
  /** The line under the fields, for a plan that starts now or later. */
  summaryNew: (count: number, total: string, last: string) => `${count} ${count === 1 ? 'payment' : 'payments'} · ${total} in all · last one in ${last}`,
  /** The same for a plan that runs already. */
  summaryRunning: (left: number, of: number, owed: string, last: string) => `${left} of ${of} left · ${owed} still owed · last one in ${last}`,
  lastIsSmaller: (amount: string) => `The last payment is ${amount}.`,
  allPaid: (last: string) => `The last payment was in ${last}, so nothing is left to plan.`,
  countIsWhole: '"Payments" is a whole number, like 12.',
  doNotFit: 'These figures do not make a plan: the payments have to add up to the total.',
  categoryHelp: 'Where the payment stands under Expenses.',
  add: 'Add installments',
  couldNotAdd: 'Could not add the installments.',
  /** In the account's dialog and on the Household page: the plan a loan was entered as. */
  planSays: (count: number, payment: string, total: string, first: string, last: string) => `Installment plan: ${count} ${count === 1 ? 'payment' : 'payments'} of ${payment}, ${total} in all, from ${first} to ${last}.`,
  kind: 'Installments',
  newPlan: 'New installment plan…',
}
