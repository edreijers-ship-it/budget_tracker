import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES, importRows, parseCSV } from "../src";
import { account, testContext, tx } from "./helpers";

const bank = account({ id: "bank" });
const card = account({ id: "card", type: "credit" });
const run = (csv: string, opts: { acc?: typeof bank; existing?: ReturnType<typeof tx>[] } = {}) => {
  const p = parseCSV(csv);
  return importRows(
    { rows: p.rows, mapping: p.mapping, account: opts.acc ?? bank, existing: opts.existing ?? [], categories: DEFAULT_CATEGORIES, today: "2026-12-05" },
    testContext(),
  );
};

describe("importRows", () => {
  it("imports, categorises and stamps owner and sync fields", () => {
    const r = run("Date;Description;Amount\n01.12.2026;RIMI Teika;-23,40\n02.12.2026;Salary December;2100,00\n");
    expect(r).toMatchObject({ imported: 2, skipped: 0, duplicates: 0, flagged: 0, fees: 0 });
    expect(r.transactions[0]).toMatchObject({
      accountId: "bank", date: "2026-12-01", description: "RIMI Teika", amount: -23.4, category: "Groceries",
      isTransfer: false, ownerId: "user_1", updatedAt: "2026-12-05T12:00:00.000Z",
    });
    expect(r.transactions[1]!.category).toBe("Income");
  });

  it("skips totals, notes and zero lines", () => {
    const r = run("Date;Description;Amount\nOpening balance;;\n01.12.2026;Rimi;0\n01.12.2026;Rimi;-1\nTotal;;\n");
    expect(r).toMatchObject({ imported: 1, skipped: 3 });
  });

  it("keeps unreadable rows but sends them to review", () => {
    const r = run("Date;Description;Amount\n01.12.2026;Rimi;-1\n??;Maxima;-2\n03.12.2026;Lidl;abc\n");
    expect(r.imported).toBe(3);
    expect(r.transactions[1]).toMatchObject({ date: "2026-12-01", amount: -2 });
    expect(r.transactions[1]!.review).toMatch(/Date couldn't be read \(“\?\?”\)/);
    expect(r.transactions[2]!.review).toMatch(/Amount couldn't be read/);
    expect(r.flagged).toBe(2);
  });

  it("ignores rows already stored, so a statement can be imported twice", () => {
    const csv = "Date;Description;Amount\n01.12.2026;Rimi;-1\n02.12.2026;Lidl;-2\n";
    const first = run(csv).transactions;
    const again = run(csv, { existing: first });
    expect(again).toMatchObject({ imported: 0, duplicates: 2 });
    // ...but not rows stored on another account, or soft-deleted ones
    expect(run(csv, { existing: first.map((t) => ({ ...t, accountId: "other" })) }).imported).toBe(2);
    expect(run(csv, { existing: first.map((t) => ({ ...t, deleted: true })) }).imported).toBe(2);
  });

  it("books a fee column as its own Fees & charges transaction", () => {
    const r = run("Started Date,Description,Amount,Fee\n2026-12-01 10:00:00,Top-up,100.00,0.00\n2026-12-02 11:00:00,ATM Riga,-50.00,1.50\n");
    expect(r).toMatchObject({ imported: 2, fees: 1 });
    expect(r.transactions[2]).toMatchObject({ amount: -1.5, category: "Fees & charges", description: "Fee — ATM Riga", date: "2026-12-02" });
  });

  it("flags money in, card refunds, missing descriptions, no category and possible duplicates", () => {
    const existing = [tx({ accountId: "bank", date: "2026-12-03", amount: -9.99, description: "Spotify" })];
    const r = run("Date;Description;Amount\n01.12.2026;From Janis;50\n02.12.2026;;-3\n03.12.2026;Something odd;-9,99\n", { existing });
    expect(r.transactions.map((t) => t.review)).toEqual([
      "Money in: income, a refund or a transfer?",
      "No description; No category matched",
      "No category matched; Possible duplicate of “Spotify”",
    ]);
    const c = run("Date;Description;Amount\n01.12.2026;Payment received;300\n", { acc: card });
    expect(c.transactions[0]!.review).toBe("Money into a credit card: a refund or a card repayment?");
  });
});
