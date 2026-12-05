import { type Account, type PlannedItem, type Transaction, addMonths, daysInMonth, defaultContext, isoOf, lastMonths, round2 } from "@budget/core";
import { db } from "./db";
import { currentMonth, ownerId, wipeAll } from "./store";

/** Six months of sample data, so the app can be tried without importing anything. Replaces current data. */
export async function loadDemo(): Promise<void> {
  const owner = await ownerId(), c = defaultContext(owner), now = c.now();
  const base = { ownerId: owner, updatedAt: now };
  const cur = currentMonth(), months = lastMonths(cur, 6), today = new Date().getDate();
  const acc = (id: string, name: string, type: Account["type"], startingBalance: number, more: Partial<Account> = {}): Account =>
    ({ ...base, id, name, type, startingBalance, ...more });
  const A = acc("acc_swed", "Swedbank", "bank", 1850, { order: 1 });
  const B = acc("acc_seb", "SEB Savings", "savings", 4200, { order: 2 });
  const C = acc("acc_cash", "Cash wallet", "cash", 120, { order: 3 });
  const F = acc("acc_card", "Swedbank credit card", "credit", -320, { order: 4 });
  const D = acc("acc_fund", "Index fund", "investment", 2400, { order: 5 });
  const E = acc("acc_car", "Car loan", "loan", -9800, { order: 6, monthlyPrincipal: 207, monthlyInterest: 43.5, endDate: addMonths(cur, 40) });

  const tx: Transaction[] = [];
  const dt = (mk: string, day: number) => {
    const y = +mk.slice(0, 4), m = +mk.slice(5, 7);
    return isoOf(y, m, Math.min(day, mk === cur ? today : daysInMonth(y, m)));
  };
  const T = (a: Account, date: string, description: string, amount: number, category: string, more: Partial<Transaction> = {}) =>
    tx.push({ ...base, id: c.newId(), createdAt: now, accountId: a.id, date, description, amount, category, isTransfer: false, ...more });
  const pair = (from: Account, to: Account, date: string, amount: number, outDesc: string, inDesc: string, cat = "Other") => {
    const p = c.newId();
    T(from, date, outDesc, -amount, cat, { isTransfer: true, transferPairId: p });
    T(to, date, inDesc, amount, "Income", { isTransfer: true, transferPairId: p });
  };

  months.forEach((mk, i) => {
    const v = i * 3.17;
    T(A, dt(mk, 1), "Salary — Acme SIA", 2150, "Income", mk === cur ? { plannedId: "pl_salary" } : {});
    if (mk === cur) return;
    T(A, dt(mk, 3), "Rent payment", -650, "Housing");
    T(A, dt(mk, 6), "Rimi groceries", -round2(92.4 + v), "Groceries");
    T(A, dt(mk, 15), "Maxima", -round2(64.85 + v * 2), "Groceries");
    T(A, dt(mk, 10), "Latvenergo electricity", -round2(48.2 + i * 4.1), "Utilities");
    if (i % 2 === 0) T(A, dt(mk, 18), "Circle K fuel", -round2(55.6 + v), "Transport");
    else T(A, dt(mk, 21), "Lido restaurant", -round2(34.7 + v), "Eating out");
    if (i === 2) T(A, dt(mk, 24), "Euronics headphones", -129.99, "Shopping");
    if (i === 4) T(A, dt(mk, 12), "Apotheka", -23.45, "Health");
    pair(A, B, dt(mk, 5), 300, "Transfer to savings", "Incoming from Swedbank");
    if (i % 2 === 0) pair(A, C, dt(mk, 8), 100, "ATM withdrawal", "Cash from ATM");
    T(C, dt(mk, 13), "Market — vegetables (cash)", -round2(18.3 + i), "Groceries");
    T(F, dt(mk, 9), "Amazon.de", -round2(42.9 + v * 3), "Shopping");
    T(F, dt(mk, 17), "Wolt", -round2(19.4 + v), "Eating out");
    if (i % 3 === 0) T(F, dt(mk, 28), "Card annual fee", -24, "Fees & charges");
    T(F, dt(mk, 25), "Foreign currency fee", -round2(1.2 + i * 0.15), "Fees & charges");
    pair(A, F, dt(mk, 26), round2(85 + v * 4), "Credit card repayment", "Repayment received");
    pair(A, D, dt(mk, 10), 100, "Fund purchase", "Contribution", "Investments");
    pair(A, E, dt(mk, 15), 207, "Car loan principal", "Principal repaid", "Loan payments");
    T(A, dt(mk, 15), "Car loan interest", -round2(48 - i * 0.9), "Loan payments");
    T(D, dt(mk, 28), "Market value update", [38.2, -21.5, 44.9, 12.3, -8.4][i]!, "Investments", { isValuation: true });
  });
  T(B, dt(cur, 1), "Savings interest", 6.12, "Income");
  T(C, dt(cur, 2), "Coffee (cash)", -3.8, "Eating out");
  T(A, dt(cur, 3), "Rent payment", -650, "Housing", { plannedId: "pl_rent" });
  T(A, dt(cur, 4), "Rimi groceries", -78.15, "Groceries");
  T(F, dt(cur, 2), "PAYPAL *STEAMGAMES", -24.99, "Other", { review: "No category matched" });
  T(F, dt(cur, 3), "MERCHANT 4471 RIGA", 18.5, "Income", { review: "Money into a credit card: a refund or a card repayment?" });
  T(A, dt(cur, 4), "(no description)", -40, "Other", { review: "No description; No category matched" });
  T(A, dt(cur, 2), "Transfer to SEB", -250, "Other");
  T(B, dt(cur, 4), "Incoming payment Swedbank", 250, "Income");

  const P = (id: string, name: string, kind: PlannedItem["kind"], amount: number, category: string, day: number, more: Partial<PlannedItem> = {}): PlannedItem =>
    ({ ...base, id, name, kind, amount, category, day, repeat: "monthly", accountId: A.id, ...more });
  const planned = [
    P("pl_salary", "Salary — Acme SIA", "income", 2150, "Income", 1),
    P("pl_rent", "Rent", "expense", 650, "Housing", 3),
    P("pl_power", "Electricity", "expense", 60, "Utilities", 10),
    P("pl_fund", "Index fund contribution", "expense", 100, "Investments", 10, { toAccountId: D.id }),
    P("pl_car", "Car loan payment", "expense", 250.5, "Loan payments", 15, { toAccountId: E.id }),
    P("pl_gift", "Christmas gifts", "expense", 250, "Shopping", 20, { repeat: "once", month: cur, accountId: "" }),
  ];
  const limits: Record<string, number> = { Housing: 650, Groceries: 420, "Eating out": 150, Transport: 120, Utilities: 140, Health: 60, Shopping: 150, Entertainment: 60, Other: 80 };

  await wipeAll();
  await db.accounts.bulkPut([A, B, C, F, D, E]);
  await db.transactions.bulkPut(tx);
  await db.planned.bulkPut(planned);
  await db.budgets.bulkPut(Object.entries(limits).map(([category, amount]) => ({ ...base, id: c.newId(), category, amount })));
}
