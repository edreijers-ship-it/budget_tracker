import { beforeEach, describe, expect, it } from "vitest";
import { TABS } from "@budget/core";
import { BudgetDB, setDatabase } from "../src/db";
import { SheetsApi, spreadsheetIdFrom } from "../src/google";
import * as S from "../src/store";
import { connectSheet, disconnectSheet, syncConfig, syncOnce } from "../src/sync";
import { FakeSheets } from "./fakeSheets";

let n = 0;
const devices: Record<string, BudgetDB> = {};
const use = (name: string) => { devices[name] ??= new BudgetDB(`sync-${name}-${++n}`); setDatabase(devices[name]!); };
let sheets: FakeSheets, api: SheetsApi;
const ID = "1zaJ-x_PTe8rZ_HW3cH_5eK-6JeWatcr";

/** The sheet as the v1 Claude app leaves it. */
const v1Sheet = () => ({
  Transactions: [[...TABS.Transactions.header],
    ["v1t1", "2026-12-01", "Rimi", -12.5, "Groceries", "acc_swed", false, "", "2026-12-01T10:00:00Z", false, false, "", ""],
    ["v1t2", "2026-12-02", "Old deleted row", -1, "Other", "acc_swed", false, "", "", true, false, "", ""]],
  Accounts: [[...TABS.Accounts.header], ["acc_swed", "Swedbank", "bank", 1850, 0, false, "", "", ""], ["acc_car", "Car loan", "loan", -9800, 1, false, 207, 43.5, "2030-04"]],
  Planned: [[...TABS.Planned.header], ["pl_rent", "Rent", "expense", 650, "Housing", "acc_swed", 3, "monthly", "", false, ""]],
  Budgets: [[...TABS.Budgets.header], ["Groceries", 420]],
  Settings: [[...TABS.Settings.header], ["schemaVersion", 1], ["categories", JSON.stringify(["Income", "Groceries", "Housing", "Other"])], ["rejectedPairs", "[]"], ["transferWindowDays", 4]],
});

beforeEach(() => {
  sheets = new FakeSheets();
  api = new SheetsApi(async () => "token", sheets.fetch);
  S.setContextForTests(null);
  for (const k of Object.keys(devices)) delete devices[k];
});

describe("Google Sheets sync", () => {
  it("parses spreadsheet links", () => {
    expect(spreadsheetIdFrom(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`)).toBe(ID);
    expect(spreadsheetIdFrom(ID)).toBe(ID);
    expect(spreadsheetIdFrom("hello")).toBeNull();
  });

  it("opens the Claude app's sheet, and phone and PC stay in step through it", async () => {
    sheets.add(ID, "Budget Tracker Data", v1Sheet());

    use("pc");
    await connectSheet(ID, "Budget Tracker Data");
    expect(await syncOnce(api)).toMatchObject({ pushed: 0, conflicts: 0 });
    let d = await S.loadData();
    expect(d.accounts.map((a) => a.name)).toEqual(["Swedbank", "Car loan"]);
    expect(d.accounts[1]).toMatchObject({ monthlyPrincipal: 207, endDate: "2030-04" });
    expect(d.transactions.map((t) => t.id)).toEqual(["v1t1"]);
    expect(d.budgets).toMatchObject([{ category: "Groceries", amount: 420 }]);
    expect(d.planned).toMatchObject([{ id: "pl_rent", amount: 650 }]);
    expect(d.categories).toEqual(["Income", "Groceries", "Housing", "Other"]);
    expect(sheets.calls.filter((c) => c.startsWith("POST"))).toEqual([]); // nothing written back

    use("phone");
    await connectSheet(ID, "Budget Tracker Data");
    await syncOnce(api);
    const cash = await S.addTransaction({ accountId: "acc_swed", date: "2026-12-05", description: "Coffee", amount: -3.8, category: "Groceries" });
    await syncOnce(api);
    const row = sheets.tabs(ID).Transactions.find((r) => r[0] === cash.id)!;
    expect(row.slice(1, 5)).toEqual(["2026-12-05", "Coffee", -3.8, "Groceries"]);

    use("pc");
    await S.updateTransaction("v1t1", { category: "Other" });
    await syncOnce(api);
    d = await S.loadData();
    expect(d.transactions.map((t) => t.description).sort()).toEqual(["Coffee", "Rimi"]);
    await S.deleteTransaction(cash.id);
    await syncOnce(api);

    use("phone");
    await syncOnce(api);
    d = await S.loadData();
    expect(d.transactions.map((t) => [t.id, t.category])).toEqual([["v1t1", "Other"]]);
    expect(sheets.tabs(ID).Transactions.find((r) => r[0] === cash.id)![9]).toBe(true);
  });

  it("creates a new sheet with the v1 layout and pushes this device's data", async () => {
    use("pc");
    await S.saveAccount({ name: "Wallet", type: "cash", startingBalance: 20 });
    await S.setBudget("Groceries", 300);
    const id = await api.create("Budget Tracker Data");
    await connectSheet(id, "Budget Tracker Data");
    await syncOnce(api);
    const t = sheets.tabs(id);
    expect(t.Transactions[0]).toEqual([...TABS.Transactions.header]);
    expect(t.Accounts[1]!.slice(1, 4)).toEqual(["Wallet", "cash", 20]);
    expect(t.Budgets[1]).toEqual(["Groceries", 300]);
    expect(t.Settings.map((r) => r[0])).toEqual(["key", "schemaVersion", "categories", "rejectedPairs", "transferWindowDays"]);
    expect((await syncConfig())!.lastSyncAt).toBeTruthy();
  });

  it("adds missing tabs to an older sheet", async () => {
    const { Planned: _, ...rest } = v1Sheet();
    sheets.add(ID, "Old", rest);
    use("pc");
    await connectSheet(ID, "Old");
    await syncOnce(api);
    expect(sheets.tabs(ID).Planned[0]).toEqual([...TABS.Planned.header]);
  });

  it("a failed write keeps local changes and the old base, and the next round sends them", async () => {
    sheets.add(ID, "Budget Tracker Data", v1Sheet());
    use("pc");
    await connectSheet(ID, "B");
    await syncOnce(api);
    const before = (await syncConfig())!.base;
    await S.addTransaction({ accountId: "acc_swed", date: "2026-12-05", description: "Lunch", amount: -9, category: "Groceries" });
    sheets.failOn = (c) => c.endsWith(":append"); // reading works, writing the new row fails
    await expect(syncOnce(api)).rejects.toThrow(/Backend error/);
    expect((await syncConfig())!.base).toEqual(before);
    expect(sheets.tabs(ID).Transactions.some((r) => r[2] === "Lunch")).toBe(false);
    sheets.failOn = null;
    await syncOnce(api);
    expect(sheets.tabs(ID).Transactions.some((r) => r[2] === "Lunch")).toBe(true);
  });

  it("deleting all data on a device stops syncing instead of emptying the sheet", async () => {
    sheets.add(ID, "Budget Tracker Data", v1Sheet());
    use("pc");
    await connectSheet(ID, "B");
    await syncOnce(api);
    await S.wipeAll();
    expect(await syncConfig()).toBeNull();
    await expect(syncOnce(api)).rejects.toThrow(/Not connected/);
    expect(sheets.tabs(ID).Transactions).toHaveLength(3);
    await disconnectSheet();
  });
});
