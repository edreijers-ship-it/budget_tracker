import type { Account, Budget, ISODate, MonthKey, Transaction } from "./model";
import { monthKey, round2 } from "./util";

/** Transfers and value updates never count as income or spending. */
export const countsAsIncomeOrExpense = (t: Transaction): boolean => !t.deleted && !t.isTransfer && !t.isValuation;

/** Account balance, optionally as of the end of `upTo` (inclusive). */
export function balance(account: Account, transactions: readonly Transaction[], upTo?: ISODate): number {
  let b = account.startingBalance;
  for (const t of transactions) if (!t.deleted && t.accountId === account.id && (!upTo || t.date <= upTo)) b += t.amount;
  return round2(b);
}

export function netWorth(accounts: readonly Account[], transactions: readonly Transaction[], upTo?: ISODate): number {
  return round2(accounts.filter((a) => !a.deleted).reduce((s, a) => s + balance(a, transactions, upTo), 0));
}

export function monthTotals(transactions: readonly Transaction[], mk: MonthKey): { income: number; expenses: number } {
  let income = 0, expenses = 0;
  for (const t of transactions) {
    if (!countsAsIncomeOrExpense(t) || monthKey(t.date) !== mk) continue;
    if (t.amount > 0) income += t.amount; else expenses -= t.amount;
  }
  return { income: round2(income), expenses: round2(expenses) };
}

export function spendByCategory(transactions: readonly Transaction[], mk: MonthKey): Record<string, number> {
  const m: Record<string, number> = {};
  for (const t of transactions) {
    if (!countsAsIncomeOrExpense(t) || t.amount >= 0 || monthKey(t.date) !== mk) continue;
    m[t.category] = round2((m[t.category] ?? 0) - t.amount);
  }
  return m;
}

export interface BudgetLine {
  category: string;
  limit: number;
  spent: number;
  remaining: number;
  /** Spent as a share of the limit (0–∞); 1 when there is no limit but money was spent. */
  ratio: number;
  over: boolean;
}

/** Budget progress for every expense category that has a limit or spending this month. */
export function budgetStatus(
  budgets: readonly Budget[],
  transactions: readonly Transaction[],
  categories: readonly string[],
  mk: MonthKey,
): BudgetLine[] {
  const spend = spendByCategory(transactions, mk);
  const limits = new Map(budgets.filter((b) => !b.deleted).map((b) => [b.category, b.amount]));
  return categories
    .filter((c) => c !== "Income" && (limits.has(c) || spend[c]))
    .map((category) => {
      const limit = limits.get(category) ?? 0, spent = spend[category] ?? 0;
      return {
        category,
        limit,
        spent,
        remaining: round2(limit - spent),
        ratio: limit ? spent / limit : spent ? 1 : 0,
        over: limit ? spent > limit : spent > 0,
      };
    });
}
