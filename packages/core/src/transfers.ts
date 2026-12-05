import type { Context, Transaction } from "./model";
import { dayNumber, round2 } from "./util";

export interface TransferSuggestion {
  out: Transaction;
  in: Transaction;
  /** Days between the two halves. */
  gapDays: number;
}

export const pairKey = (outId: string, inId: string): string => `${outId}|${inId}`;

/**
 * Suggests transfers between the user's own accounts: an outgoing and an incoming
 * transaction on different accounts, equal amounts (within 2 cents), at most
 * `windowDays` apart. Each incoming transaction is used once; the closest date wins.
 * Pairs the user rejected are never suggested again.
 */
export function detectTransfers(
  transactions: readonly Transaction[],
  opts: { windowDays: number; rejectedPairs?: readonly string[] },
): TransferSuggestion[] {
  const win = opts.windowDays > 0 ? opts.windowDays : 4;
  const rejected = new Set(opts.rejectedPairs ?? []);
  const cand = transactions
    .filter((t) => !t.deleted && !t.isTransfer && !t.isValuation)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  const outs = cand.filter((t) => t.amount < 0);
  const ins = cand.filter((t) => t.amount > 0);
  const used = new Set<string>();
  const res: TransferSuggestion[] = [];
  for (const o of outs) {
    let best: Transaction | null = null, bestGap = Infinity;
    for (const i of ins) {
      if (used.has(i.id) || i.accountId === o.accountId) continue;
      if (Math.abs(round2(i.amount + o.amount)) > 0.02) continue; // round first: 200.02 - 200 is 0.0200000001
      const gap = Math.abs(dayNumber(i.date) - dayNumber(o.date));
      if (gap > win || rejected.has(pairKey(o.id, i.id))) continue;
      if (gap < bestGap) { best = i; bestGap = gap; }
    }
    if (best) { used.add(best.id); res.push({ out: o, in: best, gapDays: bestGap }); }
  }
  return res;
}

/** Returns the updated pair of transactions, marked as one transfer. Review flags are cleared. */
export function confirmTransfer(out: Transaction, inn: Transaction, ctx: Context): [Transaction, Transaction] {
  const transferPairId = ctx.newId(), updatedAt = ctx.now();
  const mark = (t: Transaction): Transaction => ({ ...t, isTransfer: true, transferPairId, review: "", updatedAt });
  return [mark(out), mark(inn)];
}

/** Returns the transactions changed by unmarking `id` and its other half. */
export function unmarkTransfer(transactions: readonly Transaction[], id: string, ctx: Context): Transaction[] {
  const t = transactions.find((x) => x.id === id);
  if (!t) return [];
  const pid = t.transferPairId, updatedAt = ctx.now();
  return transactions
    .filter((x) => x.id === id || (pid && x.transferPairId === pid))
    .map((x) => ({ ...x, isTransfer: false, transferPairId: null, updatedAt }));
}
