import { beforeEach, describe, expect, it } from "vitest";
import { detectTransfers, plannedFor } from "@budget/core";
import { BudgetDB, db, setDatabase } from "../src/db";
import { loadDemo } from "../src/demo";
import * as S from "../src/store";

let n = 0;
let clock = "2026-12-05T12:00:00.000Z";
beforeEach(async () => {
  setDatabase(new BudgetDB(`test-${++n}`));
  S.setContextForTests({ ownerId: "owner-1", now: () => clock, newId: () => `id${++n}x${Math.random().toString(36).slice(2, 6)}` });
});

describe("local store", () => {
  it("stamps owner and change time, and soft-deletes", async () => {
    const acc = await S.saveAccount({ name: "Bank", type: "bank", startingBalance: 100 });
    const t = await S.addTransaction({ accountId: acc.id, date: "2026-12-01", description: "Rimi", amount: -12.345, category: "Groceries" });
    expect(t).toMatchObject({ ownerId: "owner-1", updatedAt: clock, amount: -12.35 });

    clock = "2026-12-06T08:00:00.000Z";
    await S.deleteTransaction(t.id);
    const stored = await db.transactions.get(t.id);
    expect(stored).toMatchObject({ deleted: true, updatedAt: clock });
    expect((await S.loadData()).transactions).toHaveLength(0);
  });

  it("deleting an account soft-deletes its transactions", async () => {
    const a = await S.saveAccount({ name: "A", type: "bank", startingBalance: 0 });
    await S.addTransaction({ accountId: a.id, date: "2026-12-01", description: "x", amount: -1, category: "Other" });
    await S.deleteAccount(a.id);
    const d = await S.loadData();
    expect(d.accounts).toHaveLength(0);
    expect(d.transactions).toHaveLength(0);
    expect(await db.transactions.count()).toBe(1);
  });

  it("confirms, rejects and unmarks transfers", async () => {
    const a = await S.saveAccount({ name: "A", type: "bank", startingBalance: 0 });
    const b = await S.saveAccount({ name: "B", type: "savings", startingBalance: 0 });
    await S.addTransaction({ accountId: a.id, date: "2026-12-01", description: "out", amount: -50, category: "Other" });
    await S.addTransaction({ accountId: b.id, date: "2026-12-02", description: "in", amount: 50, category: "Income", review: "Money in" });
    let d = await S.loadData();
    const [s] = detectTransfers(d.transactions, { windowDays: 4 });
    await S.confirmTransfer(s!.out, s!.in);
    d = await S.loadData();
    expect(d.transactions.every((t) => t.isTransfer && !t.review)).toBe(true);
    await S.unmarkTransfer(s!.out.id);
    d = await S.loadData();
    expect(d.transactions.some((t) => t.isTransfer)).toBe(false);
    await S.rejectTransfer(s!.out, s!.in);
    d = await S.loadData();
    expect(detectTransfers(d.transactions, { windowDays: 4, rejectedPairs: d.rejectedPairs })).toEqual([]);
  });

  it("budgets, categories and plan", async () => {
    await S.addCategory("Pets");
    await S.setBudget("Pets", 40);
    let d = await S.loadData();
    expect(d.categories.at(-2)).toBe("Pets");
    expect(d.budgets).toMatchObject([{ category: "Pets", amount: 40 }]);
    await S.setBudget("Pets", 0);
    expect((await S.loadData()).budgets).toEqual([]);

    const bank = await S.saveAccount({ name: "Bank", type: "bank", startingBalance: 0 });
    await S.addTransaction({ accountId: bank.id, date: "2026-12-01", description: "Vet", amount: -30, category: "Pets" });
    await S.removeCategory("Pets");
    d = await S.loadData();
    expect(d.categories).not.toContain("Pets");
    expect(d.transactions[0]!.category).toBe("Other");

    await S.addPlanned({ kind: "expense", name: "Rent", amount: 600, category: "Housing", day: 3, repeat: "monthly" });
    d = await S.loadData();
    const [rent] = plannedFor(d.planned, d.transactions, "2026-12");
    expect(await S.markPlannedDone(rent!, d.accounts)).toBe(true);
    d = await S.loadData();
    expect(plannedFor(d.planned, d.transactions, "2026-12")[0]!.isDone).toBe(true);
  });

  it("backup round-trips, keeping deletes but not the device owner id", async () => {
    await loadDemo();
    const before = await S.loadData();
    const backup = JSON.parse(JSON.stringify(await S.exportBackup()));
    expect(backup.meta.some((m: { key: string }) => m.key === "ownerId")).toBe(false);
    await S.wipeAll();
    expect((await S.loadData()).accounts).toHaveLength(0);
    await S.restoreBackup(backup);
    const after = await S.loadData();
    expect(after.transactions.length).toBe(before.transactions.length);
    expect(after.accounts.map((a) => a.name)).toEqual(before.accounts.map((a) => a.name));
    await expect(S.restoreBackup({ nope: 1 } as never)).rejects.toThrow(/isn't a Budget Tracker backup/);
  });

  it("demo data has review items and a transfer suggestion", async () => {
    await loadDemo();
    const d = await S.loadData();
    expect(d.accounts).toHaveLength(6);
    expect(d.transactions.filter((t) => t.review).length).toBe(3);
    expect(detectTransfers(d.transactions, { windowDays: 4 }).length).toBeGreaterThanOrEqual(1);
  });
});
