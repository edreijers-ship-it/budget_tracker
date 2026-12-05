import { describe, expect, it } from "vitest";
import {
  balance, budgetStatus, cardMonth, investmentSummary, loanSummary, monthTotals, netWorth,
  setInvestmentValue, setLoanBalance, spendByCategory,
} from "../src";
import { account, testContext, tx } from "./helpers";

const bank = account({ id: "bank", startingBalance: 1000 });
const T = [
  tx({ accountId: "bank", date: "2026-11-30", amount: 2000, category: "Income" }),
  tx({ accountId: "bank", date: "2026-12-01", amount: -100.1, category: "Groceries" }),
  tx({ accountId: "bank", date: "2026-12-02", amount: -0.2, category: "Groceries" }),
  tx({ accountId: "bank", date: "2026-12-03", amount: -500, isTransfer: true }),
  tx({ accountId: "bank", date: "2026-12-04", amount: -50, category: "Health", deleted: true }),
];

describe("ledger", () => {
  it("balance counts transfers but not deleted rows, and can stop at a date", () => {
    expect(balance(bank, T)).toBe(2399.7);
    expect(balance(bank, T, "2026-11-30")).toBe(3000);
    expect(netWorth([bank, account({ id: "x", startingBalance: -0.3, deleted: true })], T)).toBe(2399.7);
  });
  it("month totals and category spend leave out transfers and value updates", () => {
    const withVal = [...T, tx({ accountId: "bank", date: "2026-12-05", amount: 30, isValuation: true })];
    expect(monthTotals(withVal, "2026-12")).toEqual({ income: 0, expenses: 100.3 });
    expect(spendByCategory(withVal, "2026-12")).toEqual({ Groceries: 100.3 });
  });
  it("budget status", () => {
    const b = [{ id: "b1", ownerId: "user_1", updatedAt: "", category: "Groceries", amount: 80 },
               { id: "b2", ownerId: "user_1", updatedAt: "", category: "Health", amount: 40 }];
    expect(budgetStatus(b, T, ["Income", "Groceries", "Health", "Other"], "2026-12")).toEqual([
      { category: "Groceries", limit: 80, spent: 100.3, remaining: -20.3, ratio: 100.3 / 80, over: true },
      { category: "Health", limit: 40, spent: 0, remaining: 40, ratio: 0, over: false },
    ]);
  });
});

describe("loans", () => {
  const loan = account({ id: "car", type: "loan", startingBalance: -9800, monthlyPrincipal: 207, monthlyInterest: 43.5, endDate: "2030-04" });
  it("summarises payment, rate, term and shortfall", () => {
    const s = loanSummary(loan, [], "2026-12");
    expect(s).toMatchObject({ owed: 9800, monthlyPayment: 250.5, paymentsLeft: 40, monthsAtCurrentPace: 48, payoffMonth: "2030-12", paidOff: false });
    expect(s.approxAnnualRatePct).toBeCloseTo(5.33, 2);
    expect(s.owedAtEnd).toBe(1520); // 9800 - 207*40: a balloon or rate change?
  });
  it("is paid off at zero, and lender balance updates set the balance owed", () => {
    const ctx = testContext();
    const upd = setLoanBalance(loan, [], 9500, "2026-12-05", ctx)!;
    expect(upd).toMatchObject({ amount: 300, isValuation: true, category: "Loan payments" });
    expect(loanSummary(loan, [upd], "2026-12").owed).toBe(9500);
    expect(setLoanBalance(loan, [], 9800, "2026-12-05", ctx)).toBeNull();
    expect(loanSummary(account({ id: "l", type: "loan" }), [], "2026-12")).toMatchObject({ paidOff: true, monthsAtCurrentPace: null, paymentsLeft: null });
  });
});

describe("investments and cards", () => {
  it("separates contributions from gains", () => {
    const fund = account({ id: "fund", type: "investment", startingBalance: 2400 });
    const ctx = testContext();
    const t = [tx({ accountId: "fund", date: "2026-11-01", amount: 100, isTransfer: true })];
    const v = setInvestmentValue(fund, t, 2650, "2026-12-01", ctx)!;
    expect(v).toMatchObject({ amount: 150, isValuation: true });
    expect(investmentSummary(fund, [...t, v])).toEqual({ value: 2650, contributed: 2500, gain: 150, gainPct: 6 });
  });
  it("splits card spending from fees", () => {
    const c = account({ id: "card", type: "credit" });
    const t = [
      tx({ accountId: "card", date: "2026-12-01", amount: -40, category: "Shopping" }),
      tx({ accountId: "card", date: "2026-12-01", amount: -2.5, category: "Fees & charges" }),
      tx({ accountId: "card", date: "2026-12-10", amount: 42.5, isTransfer: true }),
      tx({ accountId: "card", date: "2026-11-01", amount: -9, category: "Fees & charges" }),
    ];
    expect(cardMonth(c, t, "2026-12")).toEqual({ spent: 40, fees: 2.5 });
  });
});
