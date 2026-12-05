import type { Account, Context, ISODate, MonthKey, Transaction } from "./model";
import { balance, countsAsIncomeOrExpense } from "./ledger";
import { addMonths, monthKey, monthsBetween, round2 } from "./util";

/* ----------------------------- loans ----------------------------- */

export interface LoanSummary {
  owed: number;
  monthlyPayment: number;
  /** Interest × 12 / owed, as a percentage; null without interest or debt. */
  approxAnnualRatePct: number | null;
  /** Payments left until the end of the term; null without an end date. */
  paymentsLeft: number | null;
  /** Months to pay off at the current principal rate; null without a principal. */
  monthsAtCurrentPace: number | null;
  /** Still owed at the end of the term at the current principal rate (positive = a shortfall, negative = paid off early). */
  owedAtEnd: number | null;
  /** Month it is paid off at the current principal rate. */
  payoffMonth: MonthKey | null;
  paidOff: boolean;
}

export function loanSummary(loan: Account, transactions: readonly Transaction[], currentMonth: MonthKey): LoanSummary {
  const owed = -balance(loan, transactions);
  const pr = loan.monthlyPrincipal ?? 0, it = loan.monthlyInterest ?? 0;
  const left = loan.endDate ? Math.max(0, monthsBetween(currentMonth, loan.endDate)) : null;
  const atPace = pr > 0 && owed > 0 ? Math.ceil(owed / pr) : null;
  return {
    owed,
    monthlyPayment: round2(pr + it),
    approxAnnualRatePct: owed > 0 && it > 0 ? round2(((it * 12) / owed) * 100) : null,
    paymentsLeft: left,
    monthsAtCurrentPace: atPace,
    owedAtEnd: left != null && pr > 0 ? round2(owed - pr * left) : null,
    payoffMonth: atPace != null ? addMonths(currentMonth, atPace) : null,
    paidOff: owed <= 0,
  };
}

/** A lender balance update: a value transaction that brings the balance owed to `owed`. Null if nothing changes. */
export function setLoanBalance(loan: Account, transactions: readonly Transaction[], owed: number, date: ISODate, ctx: Context): Transaction | null {
  const diff = round2(-Math.abs(owed) - balance(loan, transactions));
  if (!diff) return null;
  const now = ctx.now();
  return { id: ctx.newId(), ownerId: ctx.ownerId, updatedAt: now, createdAt: now, accountId: loan.id, date,
    description: "Balance update from lender", amount: diff, category: "Loan payments", isTransfer: false, isValuation: true };
}

/* -------------------------- investments -------------------------- */

export interface InvestmentSummary {
  value: number;
  /** Starting balance plus money moved in or out (everything except value updates). */
  contributed: number;
  gain: number;
  gainPct: number | null;
}

export function investmentSummary(acc: Account, transactions: readonly Transaction[]): InvestmentSummary {
  const own = transactions.filter((t) => !t.deleted && t.accountId === acc.id);
  const contributed = round2(acc.startingBalance + own.filter((t) => !t.isValuation).reduce((s, t) => s + t.amount, 0));
  const gain = round2(own.filter((t) => t.isValuation).reduce((s, t) => s + t.amount, 0));
  return { value: balance(acc, transactions), contributed, gain, gainPct: contributed > 0 ? round2((gain / contributed) * 100) : null };
}

/** A market value update that brings the account to `value`. Null if nothing changes. */
export function setInvestmentValue(acc: Account, transactions: readonly Transaction[], value: number, date: ISODate, ctx: Context): Transaction | null {
  const diff = round2(value - balance(acc, transactions));
  if (!diff) return null;
  const now = ctx.now();
  return { id: ctx.newId(), ownerId: ctx.ownerId, updatedAt: now, createdAt: now, accountId: acc.id, date,
    description: "Market value update", amount: diff, category: "Investments", isTransfer: false, isValuation: true };
}

/* -------------------------- credit cards ------------------------- */

export interface CardMonth {
  spent: number;
  fees: number;
}

/** Card spending and fees (category "Fees & charges") in one month. */
export function cardMonth(card: Account, transactions: readonly Transaction[], mk: MonthKey): CardMonth {
  let spent = 0, fees = 0;
  for (const t of transactions) {
    if (t.accountId !== card.id || !countsAsIncomeOrExpense(t) || t.amount >= 0 || monthKey(t.date) !== mk) continue;
    if (t.category === "Fees & charges") fees -= t.amount; else spent -= t.amount;
  }
  return { spent: round2(spent), fees: round2(fees) };
}
