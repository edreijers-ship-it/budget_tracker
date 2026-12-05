import type { Account, Context, ISODate, Transaction } from "./model";
import { type ColumnMapping, rowAmount } from "./csv";
import { NO_DESCRIPTION, autoCategory, reviewReasons } from "./review";
import { parseDate, parseNumber, round2 } from "./util";

export interface ImportInput {
  rows: readonly (readonly string[])[];
  mapping: ColumnMapping;
  account: Account;
  /** Transactions already stored (for duplicate detection). */
  existing: readonly Transaction[];
  categories: readonly string[];
  /** Used for a row whose date can't be read and comes first. */
  today: ISODate;
}

export interface ImportResult {
  /** New transactions to store, including separate fee transactions. */
  transactions: Transaction[];
  imported: number;
  fees: number;
  /** Lines that aren't transactions (totals, notes, zero amounts). */
  skipped: number;
  /** Rows identical to a stored transaction (same account, date, amount, description). */
  duplicates: number;
  /** New transactions sent to the review queue. */
  flagged: number;
}

const dupKey = (t: Pick<Transaction, "date" | "amount" | "description">) => `${t.date}|${t.amount}|${t.description}`;

/**
 * Turns mapped CSV rows into transactions for one account.
 * - Rows with neither a date nor an amount, and zero amounts, are skipped.
 * - A row with an unreadable date or amount is kept and sent to review.
 * - Exact repeats of stored rows are ignored, so re-importing a statement is safe.
 * - A fee column becomes its own "Fees & charges" transaction.
 */
export function importRows(input: ImportInput, ctx: Context): ImportResult {
  const { rows, mapping: mp, account, categories } = input;
  const live = input.existing.filter((t) => !t.deleted);
  const seen = new Set(live.filter((t) => t.accountId === account.id).map(dupKey));
  const others: Transaction[] = live.slice();
  const out: Transaction[] = [];
  const now = ctx.now();
  const res = { imported: 0, fees: 0, skipped: 0, duplicates: 0, flagged: 0 };
  let lastDate = input.today;

  const make = (fields: Pick<Transaction, "date" | "description" | "amount" | "category">): Transaction => ({
    id: ctx.newId(),
    ownerId: ctx.ownerId,
    updatedAt: now,
    createdAt: now,
    accountId: account.id,
    isTransfer: false,
    ...fields,
  });

  for (const r of rows) {
    const rawDate = mp.date >= 0 ? r[mp.date] : undefined;
    const rawAmt = mp.mode === "split" ? `${r[mp.credit] ?? ""} / ${r[mp.debit] ?? ""}` : r[mp.amount];
    let date = parseDate(rawDate);
    let amount = rowAmount(r, mp);
    const description = ((mp.desc >= 0 ? r[mp.desc] : "") ?? "").trim() || NO_DESCRIPTION;

    if (!date && isNaN(amount)) { res.skipped++; continue; }
    if (amount === 0 && date) { res.skipped++; continue; }

    const problems: string[] = [];
    if (!date) { problems.push(`Date couldn't be read (“${rawDate ?? ""}”)`); date = lastDate; } else lastDate = date;
    if (isNaN(amount)) { problems.push(`Amount couldn't be read (“${rawAmt ?? ""}”)`); amount = 0; }

    const key = dupKey({ date, amount, description });
    if (!problems.length && seen.has(key)) { res.duplicates++; continue; }
    seen.add(key);

    const t = make({ date, description, amount, category: autoCategory(description, amount, categories) });
    const why = [...problems, ...reviewReasons(t, account, others)];
    if (why.length) { t.review = why.join("; "); res.flagged++; }
    out.push(t); others.push(t); res.imported++;

    if (mp.fee >= 0) {
      const f = parseNumber(r[mp.fee]);
      if (!isNaN(f) && Math.abs(f) >= 0.005) {
        out.push(make({ date, description: `Fee — ${description}`, amount: -round2(Math.abs(f)), category: "Fees & charges" }));
        res.fees++;
      }
    }
  }
  return { transactions: out, ...res };
}
