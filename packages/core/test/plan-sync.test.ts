import { describe, expect, it } from "vitest";
import {
  type PlannedItem, changedSince, mergeRecords, planSummary, plannedFor, plannedPaymentDate,
  transactionsForPlannedPayment, upsert,
} from "../src";
import { account, testContext, tx } from "./helpers";

const item = (o: Partial<PlannedItem> & Pick<PlannedItem, "id" | "kind" | "amount">): PlannedItem => ({
  ownerId: "user_1", updatedAt: "", name: o.id, category: "Housing", day: 1, repeat: "monthly", ...o,
});

describe("monthly plan", () => {
  const planned = [
    item({ id: "salary", kind: "income", amount: 2000, category: "Income", day: 10 }),
    item({ id: "rent", kind: "expense", amount: 600, day: 31 }),
    item({ id: "tv", kind: "expense", amount: 300, repeat: "once", month: "2026-11" }),
    item({ id: "gone", kind: "expense", amount: 5, deleted: true }),
  ];
  const t = [
    tx({ accountId: "bank", date: "2026-02-10", amount: 2000, plannedId: "salary" }),
    tx({ accountId: "bank", date: "2026-02-05", amount: -50, category: "Groceries" }),
  ];

  it("lists items due this month with due dates clamped to the month", () => {
    const items = plannedFor(planned, t, "2026-02");
    expect(items.map((x) => [x.id, x.due, x.isDone, x.done])).toEqual([["salary", "2026-02-10", true, 2000], ["rent", "2026-02-28", false, 0]]);
    expect(plannedFor(planned, [], "2026-11").map((x) => x.id)).toEqual(["tv", "salary", "rent"]);
  });

  it("projects month end from actuals plus what's still open", () => {
    expect(planSummary(planned, t, "2026-02")).toMatchObject({
      plannedIncome: 2000, plannedExpenses: 600, remainingIncome: 0, remainingExpenses: 600,
      income: 2000, expenses: 50, projectedNet: 1350,
    });
  });

  it("books the payment date as the due date when past, else today", () => {
    const [sal] = plannedFor(planned, [], "2026-12");
    expect(plannedPaymentDate(sal!, "2026-12-05")).toBe("2026-12-05");
    expect(plannedPaymentDate(sal!, "2026-12-20")).toBe("2026-12-10");
    expect(plannedPaymentDate(plannedFor(planned, [], "2026-11")[1]!, "2026-12-20")).toBe("2026-11-10");
  });

  it("creates the right transactions when marked paid", () => {
    const ctx = testContext();
    const bank = account({ id: "bank" });
    const loan = account({ id: "loan", type: "loan", startingBalance: -9800, monthlyPrincipal: 207 });
    const fund = account({ id: "fund", type: "investment" });
    const occ = (x: PlannedItem) => ({ ...x, due: "2026-12-01", done: 0, isDone: false });

    const plain = transactionsForPlannedPayment(occ(planned[1]!), bank, undefined, "2026-12-01", ctx);
    expect(plain).toMatchObject([{ accountId: "bank", amount: -600, category: "Housing", plannedId: "rent", isTransfer: false }]);
    expect(transactionsForPlannedPayment(occ(planned[0]!), bank, undefined, "2026-12-01", ctx)[0]).toMatchObject({ amount: 2000, category: "Income" });

    const loanPay = transactionsForPlannedPayment(occ(item({ id: "lp", kind: "expense", amount: 250.5, category: "Loan payments" })), bank, loan, "2026-12-01", ctx);
    expect(loanPay.map((t) => [t.accountId, t.amount, t.isTransfer, t.description])).toEqual([
      ["bank", -207, true, "lp (principal)"], ["loan", 207, true, "Principal repaid"], ["bank", -43.5, false, "lp (interest)"],
    ]);
    expect(loanPay[0]!.transferPairId).toBe(loanPay[1]!.transferPairId);

    const inv = transactionsForPlannedPayment(occ(item({ id: "inv", kind: "expense", amount: 100, category: "Investments" })), bank, fund, "2026-12-01", ctx);
    expect(inv.map((t) => [t.accountId, t.amount, t.description])).toEqual([["bank", -100, "inv"], ["fund", 100, "Contribution"]]);
  });
});

describe("sync helpers", () => {
  const r = (id: string, updatedAt: string, extra = {}) => ({ id, ownerId: "u", updatedAt, ...extra });
  it("merge keeps the newer copy, incoming wins ties, deletes are kept", () => {
    const merged = mergeRecords(
      [r("a", "2026-12-01T10:00:00Z", { v: 1 }), r("b", "2026-12-02T00:00:00Z", { v: 1 }), r("c", "2026-12-01T00:00:00Z", { v: 1 })],
      [r("a", "2026-12-01T11:00:00Z", { v: 2 }), r("b", "2026-12-01T00:00:00Z", { v: 2 }), r("c", "2026-12-01T00:00:00Z", { v: 2, deleted: true }), r("d", "2026-12-03T00:00:00Z")],
    );
    expect(merged).toEqual([
      r("a", "2026-12-01T11:00:00Z", { v: 2 }), r("b", "2026-12-02T00:00:00Z", { v: 1 }),
      r("c", "2026-12-01T00:00:00Z", { v: 2, deleted: true }), r("d", "2026-12-03T00:00:00Z"),
    ]);
  });
  it("changedSince and upsert", () => {
    const xs = [r("a", "2026-12-01T00:00:00Z"), r("b", "2026-12-03T00:00:00Z")];
    expect(changedSince(xs, null)).toHaveLength(2);
    expect(changedSince(xs, "2026-12-02T00:00:00Z").map((x) => x.id)).toEqual(["b"]);
    expect(upsert(xs, [r("b", "z"), r("c", "z")]).map((x) => [x.id, x.updatedAt])).toEqual([["a", "2026-12-01T00:00:00Z"], ["b", "z"], ["c", "z"]]);
  });
});
