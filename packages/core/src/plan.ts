import type { Account, Context, ISODate, MonthKey, PlannedItem, Transaction } from "./model";
import { monthTotals } from "./ledger";
import { daysInMonth, isoOf, monthKey, round2 } from "./util";

export interface PlannedOccurrence extends PlannedItem {
  due: ISODate;
  /** Total of linked transactions this month. */
  done: number;
  isDone: boolean;
}

/** Plan items that fall in month `mk`, with their due date and whether they've been paid/received. */
export function plannedFor(planned: readonly PlannedItem[], transactions: readonly Transaction[], mk: MonthKey): PlannedOccurrence[] {
  const y = +mk.slice(0, 4), m = +mk.slice(5, 7);
  return planned
    .filter((x) => !x.deleted && (x.repeat === "monthly" || x.month === mk))
    .map((x) => {
      const due = isoOf(y, m, Math.min(Math.max(1, x.day), daysInMonth(y, m)));
      const linked = transactions.filter((t) => !t.deleted && t.plannedId === x.id && monthKey(t.date) === mk);
      return { ...x, due, done: round2(linked.reduce((s, t) => s + Math.abs(t.amount), 0)), isDone: linked.length > 0 };
    })
    .sort((a, b) => a.due.localeCompare(b.due));
}

export interface PlanSummary {
  items: PlannedOccurrence[];
  plannedIncome: number;
  plannedExpenses: number;
  remainingIncome: number;
  remainingExpenses: number;
  income: number;
  expenses: number;
  /** Actual so far plus what's still planned. */
  projectedNet: number;
}

export function planSummary(planned: readonly PlannedItem[], transactions: readonly Transaction[], mk: MonthKey): PlanSummary {
  const items = plannedFor(planned, transactions, mk);
  const { income, expenses } = monthTotals(transactions, mk);
  const sum = (k: PlannedItem["kind"], openOnly: boolean) =>
    round2(items.filter((x) => x.kind === k && (!openOnly || !x.isDone)).reduce((s, x) => s + x.amount, 0));
  const remainingIncome = sum("income", true), remainingExpenses = sum("expense", true);
  return {
    items,
    plannedIncome: sum("income", false),
    plannedExpenses: sum("expense", false),
    remainingIncome,
    remainingExpenses,
    income,
    expenses,
    projectedNet: round2(income - expenses + remainingIncome - remainingExpenses),
  };
}

/**
 * The transactions that "Mark paid / received" creates for a plan occurrence.
 * - Plain income/expense: one transaction.
 * - Paying into a loan or investment: a transfer from `from` to that account. For a loan
 *   with a monthly principal smaller than the payment, only the principal is the transfer
 *   and the rest is booked as an interest expense.
 */
export function transactionsForPlannedPayment(
  item: PlannedOccurrence,
  from: Account,
  to: Account | undefined,
  date: ISODate,
  ctx: Context,
): Transaction[] {
  const now = ctx.now();
  const base = { ownerId: ctx.ownerId, updatedAt: now, createdAt: now, date };
  if (to && item.kind === "expense" && to.id !== from.id) {
    const pr = to.monthlyPrincipal ?? 0;
    const principal = to.type === "loan" && pr > 0 && pr < item.amount ? pr : item.amount;
    const pid = ctx.newId();
    const out: Transaction[] = [
      { ...base, id: ctx.newId(), accountId: from.id, description: item.name + (principal < item.amount ? " (principal)" : ""),
        amount: -principal, category: item.category, isTransfer: true, transferPairId: pid, plannedId: item.id },
      { ...base, id: ctx.newId(), accountId: to.id, description: to.type === "loan" ? "Principal repaid" : "Contribution",
        amount: principal, category: "Income", isTransfer: true, transferPairId: pid },
    ];
    if (principal < item.amount)
      out.push({ ...base, id: ctx.newId(), accountId: from.id, description: item.name + " (interest)",
        amount: -round2(item.amount - principal), category: item.category, isTransfer: false, plannedId: item.id });
    return out;
  }
  return [{ ...base, id: ctx.newId(), accountId: from.id, description: item.name,
    amount: item.kind === "income" ? item.amount : -item.amount,
    category: item.kind === "income" ? "Income" : item.category, isTransfer: false, plannedId: item.id }];
}

/** Date to book a plan payment on: the due date if it's past or in another month, else today. */
export function plannedPaymentDate(item: PlannedOccurrence, today: ISODate): ISODate {
  return item.due < today || monthKey(item.due) !== monthKey(today) ? item.due : today;
}
