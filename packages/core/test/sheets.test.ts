import { describe, expect, it } from "vitest";
import {
  type LocalAll, type SheetTabs, type SyncBase, type Transaction, applyWriteToTabs, decodeTx, emptyBase,
  encodeTx, headerWrites, planSync, threeWayMerge, upsert,
} from "../src";
import { account, testContext, tx } from "./helpers";

const emptyTabs = (): SheetTabs => applyWriteToTabs({ Transactions: [], Accounts: [], Planned: [], Budgets: [], Settings: [] }, { updates: headerWrites(), appendTransactions: [], clears: [] });
const settings = { categories: ["Income", "Groceries", "Other"], rejectedPairs: [], transferWindowDays: 4 };
const emptyLocal = (): LocalAll => ({ accounts: [], transactions: [], budgets: [], planned: [], settings });

/** One device: its records, and the base it saved. */
class Device {
  local = emptyLocal();
  base: SyncBase = emptyBase();
  ctx = testContext("dev");
  sync(sheet: { tabs: SheetTabs }) {
    const p = planSync(this.local, sheet.tabs, this.base, this.ctx);
    sheet.tabs = applyWriteToTabs(sheet.tabs, p.write);
    this.local = {
      accounts: upsert(this.local.accounts, p.local.accounts), transactions: upsert(this.local.transactions, p.local.transactions),
      budgets: upsert(this.local.budgets, p.local.budgets), planned: upsert(this.local.planned, p.local.planned),
      settings: p.local.settings ?? this.local.settings,
    };
    this.base = p.base;
    return p;
  }
  live = () => this.local.transactions.filter((t) => !t.deleted);
}

describe("threeWayMerge", () => {
  const m = (l: [string, string | null][], r: [string, string | null][], b: Record<string, string | null>) =>
    threeWayMerge(new Map(l), new Map(r), b);
  it("takes the side that changed", () => {
    const o = m([["a", "L"], ["b", "B"]], [["a", "B"], ["b", "R"]], { a: "B", b: "B" });
    expect([...o.result]).toEqual([["a", "L"], ["b", "R"]]);
    expect(o.takeRemote).toEqual(["b"]);
    expect(o.pushNeeded).toBe(true);
  });
  it("keeps local on conflicts, but never loses an edit to a delete", () => {
    const o = m([["a", "L"], ["b", null]], [["a", "R"], ["b", "R"]], { a: "B", b: "B" });
    expect([...o.result]).toEqual([["a", "L"], ["b", "R"]]);
    expect(o.conflicts).toEqual(["a", "b"]);
  });
  it("treats keys missing on one side as deleted there", () => {
    const o = m([["a", "B"]], [], { a: "B" });
    expect(o.result.get("a")).toBeNull();
    expect(o.takeRemote).toEqual(["a"]);
  });
});

describe("transaction codec", () => {
  it("reads v1 rows, including Latvian number text and TRUE strings", () => {
    const d = decodeTx(["t1", "05.12.2026", "Rimi", "-12,50", "Groceries", "acc", "FALSE", "", "", "FALSE", "TRUE", "", "check"]);
    expect(d).toMatchObject({ id: "t1", date: "2026-12-05", amount: -12.5, isValuation: true, review: "check", deleted: false });
    expect(decodeTx(["", "2026-12-05", "x", 1])).toBeNull();
    expect(decodeTx(["t2", "not a date", "x", 1])).toBeNull();
  });
  it("round-trips", () => {
    const t = tx({ id: "t", accountId: "a", date: "2026-12-01", amount: -3.5, plannedId: "p", review: "r", createdAt: "c" });
    expect(encodeTx(decodeTx(encodeTx(t))!)).toEqual(encodeTx(t));
  });
});

describe("planSync", () => {
  it("two devices and the v1 app converge through one sheet", () => {
    const sheet = { tabs: emptyTabs() };
    const pc = new Device(), phone = new Device();

    pc.local.accounts = [account({ id: "bank", name: "Bank" })];
    pc.local.transactions = [tx({ id: "t1", accountId: "bank", date: "2026-12-01", amount: -10, category: "Groceries" })];
    pc.local.budgets = [{ id: "b1", ownerId: "u", updatedAt: "x", category: "Groceries", amount: 300 }];
    const first = pc.sync(sheet);
    expect(first.stats).toMatchObject({ pulled: 0, conflicts: 0 });
    expect(sheet.tabs.Transactions).toHaveLength(2);
    expect(sheet.tabs.Accounts[1]!.slice(0, 3)).toEqual(["bank", "Bank", "bank"]);
    expect(sheet.tabs.Budgets[1]).toEqual(["Groceries", 300]);

    // phone pulls everything
    const p1 = phone.sync(sheet);
    expect(p1.stats.pulled).toBe(3); // settings are identical already
    expect(phone.live().map((t) => t.id)).toEqual(["t1"]);
    expect(phone.local.transactions[0]!.ownerId).toBe("dev");
    expect(phone.local.budgets[0]).toMatchObject({ category: "Groceries", amount: 300 });

    // phone adds cash spending; v1 edits t1 in the sheet (no timestamps there)
    phone.local.transactions = [...phone.local.transactions, tx({ id: "t2", accountId: "bank", date: "2026-12-02", amount: -4.2 })];
    phone.sync(sheet);
    sheet.tabs.Transactions[1]![2] = "Rimi edited in v1";
    sheet.tabs.Transactions[1]![3] = "-11,00";

    // pc deletes nothing but gets both changes, and pushes nothing back
    const p2 = pc.sync(sheet);
    expect(p2.stats).toMatchObject({ pulled: 2, pushed: 0 });
    expect(pc.live().find((t) => t.id === "t1")).toMatchObject({ description: "Rimi edited in v1", amount: -11 });

    // pc deletes t2: the row is flagged deleted, the phone removes it
    pc.local.transactions = pc.local.transactions.map((t) => (t.id === "t2" ? { ...t, deleted: true } : t));
    pc.sync(sheet);
    expect(sheet.tabs.Transactions.find((r) => r[0] === "t2")![9]).toBe(true);
    phone.sync(sheet);
    expect(phone.live().map((t) => t.id)).toEqual(["t1"]);

    // v1 compacts the tab (drops deleted rows, reorders): no spurious changes
    sheet.tabs.Transactions = [sheet.tabs.Transactions[0]!, ...sheet.tabs.Transactions.slice(1).filter((r) => r[9] !== true).reverse()];
    expect(phone.sync(sheet).stats).toMatchObject({ pulled: 0, pushed: 0 });
  });

  it("budgets and settings removed in the sheet are removed locally; accounts are rewritten without gaps", () => {
    const sheet = { tabs: emptyTabs() };
    const d = new Device();
    d.local.accounts = [account({ id: "a", order: 1 }), account({ id: "b", order: 2 }), account({ id: "c", order: 3 })];
    d.local.budgets = [{ id: "b1", ownerId: "u", updatedAt: "x", category: "Groceries", amount: 300 }];
    d.sync(sheet);
    sheet.tabs.Budgets = [sheet.tabs.Budgets[0]!];
    sheet.tabs.Settings = [sheet.tabs.Settings[0]!, ["categories", JSON.stringify(["Income", "Pets", "Other"])], ["transferWindowDays", 6]];
    const p = d.sync(sheet);
    expect(d.local.budgets[0]!.deleted).toBe(true);
    expect(d.local.settings).toMatchObject({ categories: ["Income", "Pets", "Other"], transferWindowDays: 6 });
    expect(p.stats.pushed).toBe(0);

    d.local.accounts = d.local.accounts.map((a) => (a.id === "b" ? { ...a, deleted: true } : a));
    d.sync(sheet);
    expect(sheet.tabs.Accounts.filter((r) => r.length).map((r) => r[0])).toEqual(["id", "a", "c"]);
  });

  it("a local edit wins over a different sheet edit; a local delete loses to a sheet edit", () => {
    const sheet = { tabs: emptyTabs() };
    const d = new Device();
    const t: Transaction[] = [tx({ id: "x", accountId: "a", date: "2026-12-01", amount: -1 }), tx({ id: "y", accountId: "a", date: "2026-12-01", amount: -2 })];
    d.local.transactions = t;
    d.sync(sheet);
    d.local.transactions = [{ ...t[0]!, amount: -5 }, { ...t[1]!, deleted: true }];
    sheet.tabs.Transactions[1]![3] = -6;
    sheet.tabs.Transactions[2]![3] = -7;
    const p = d.sync(sheet);
    expect(p.stats.conflicts).toBe(2);
    expect(d.live().map((x) => [x.id, x.amount])).toEqual([["x", -5], ["y", -7]]);
    expect(sheet.tabs.Transactions[1]![3]).toBe(-5);
  });
});
