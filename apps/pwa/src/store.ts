import {
  type Account, type BudgetData, type Context, type PlannedItem, type PlannedOccurrence, type Settings, type Transaction,
  DEFAULT_CATEGORIES, DEFAULT_SETTINGS, confirmTransfer as coreConfirm, defaultContext, live, pairKey,
  plannedPaymentDate, round2, setInvestmentValue as coreSetValue, setLoanBalance as coreSetLoan,
  transactionsForPlannedPayment, unmarkTransfer as coreUnmark,
} from "@budget/core";
import { type MetaRow, db } from "./db";

/* ------------------------------ identity ------------------------------ */

/** Until sign-in exists, each device gets a local owner id. It becomes the main account later. */
export async function ownerId(): Promise<string> {
  const row = await db.meta.get("ownerId");
  if (row) return row.value as string;
  const id = "local-" + defaultContext("").newId();
  await db.meta.put({ key: "ownerId", value: id, updatedAt: new Date().toISOString() });
  return id;
}

let ctxOverride: Context | null = null;
/** Tests use a deterministic clock and ids. */
export const setContextForTests = (c: Context | null) => { ctxOverride = c; };
export async function context(): Promise<Context> {
  return ctxOverride ?? defaultContext(await ownerId());
}

export const todayISO = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const currentMonth = (): string => todayISO().slice(0, 7);

/* ------------------------------ reading ------------------------------ */

async function meta<T>(key: MetaRow["key"], fallback: T): Promise<T> {
  const row = await db.meta.get(key);
  return row ? (row.value as T) : fallback;
}
async function setMeta(key: MetaRow["key"], value: unknown) {
  await db.meta.put({ key, value, updatedAt: (await context()).now() });
}

/** Everything not deleted, ready for the screens. */
export async function loadData(): Promise<BudgetData> {
  const [accounts, transactions, budgets, planned] = await Promise.all([
    db.accounts.toArray(), db.transactions.toArray(), db.budgets.toArray(), db.planned.toArray(),
  ]);
  return {
    accounts: live(accounts).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name)),
    transactions: live(transactions).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? "").localeCompare(a.createdAt ?? "")),
    budgets: live(budgets),
    planned: live(planned),
    categories: await meta("categories", [...DEFAULT_CATEGORIES]),
    rejectedPairs: await meta<string[]>("rejectedPairs", []),
    settings: { ...DEFAULT_SETTINGS, ...(await meta<Partial<Settings>>("settings", {})) },
  };
}

/* ------------------------------ accounts ------------------------------ */

export type AccountInput = Omit<Account, "id" | "ownerId" | "updatedAt"> & { id?: string };

export async function saveAccount(input: AccountInput): Promise<Account> {
  const c = await context();
  const prev = input.id ? await db.accounts.get(input.id) : undefined;
  const acc: Account = { ...prev, ...input, id: input.id ?? c.newId(), ownerId: prev?.ownerId ?? c.ownerId, updatedAt: c.now() };
  await db.accounts.put(acc);
  return acc;
}

/** Soft-deletes the account and its transactions, so the delete syncs. */
export async function deleteAccount(id: string): Promise<void> {
  const c = await context(), now = c.now();
  await db.transaction("rw", db.accounts, db.transactions, async () => {
    await db.accounts.update(id, { deleted: true, updatedAt: now });
    await db.transactions.where("accountId").equals(id).modify({ deleted: true, updatedAt: now });
  });
}

/* ---------------------------- transactions ---------------------------- */

export type TxInput = Pick<Transaction, "accountId" | "date" | "description" | "amount" | "category"> & Partial<Transaction>;

export async function addTransaction(input: TxInput): Promise<Transaction> {
  const c = await context(), now = c.now();
  const t: Transaction = { isTransfer: false, ...input, id: c.newId(), ownerId: c.ownerId, updatedAt: now, createdAt: now, amount: round2(input.amount) };
  await db.transactions.put(t);
  return t;
}

export async function updateTransaction(id: string, patch: Partial<Transaction>): Promise<void> {
  const c = await context();
  await db.transactions.update(id, { ...patch, updatedAt: c.now() });
}

export async function deleteTransaction(id: string): Promise<void> {
  await updateTransaction(id, { deleted: true });
}

export async function putTransactions(list: Transaction[]): Promise<void> {
  await db.transactions.bulkPut(list);
}

/* ------------------------------ transfers ------------------------------ */

export async function confirmTransfer(out: Transaction, inn: Transaction): Promise<void> {
  await db.transactions.bulkPut(coreConfirm(out, inn, await context()));
}

export async function rejectTransfer(out: Transaction, inn: Transaction): Promise<void> {
  const cur = await meta<string[]>("rejectedPairs", []);
  await setMeta("rejectedPairs", [...cur, pairKey(out.id, inn.id)]);
}

export async function unmarkTransfer(id: string): Promise<void> {
  const all = await db.transactions.toArray();
  await db.transactions.bulkPut(coreUnmark(live(all), id, await context()));
}

/* --------------------------- categories, budgets --------------------------- */

export async function addCategory(name: string): Promise<void> {
  const cats = await meta("categories", [...DEFAULT_CATEGORIES]);
  const n = name.trim();
  if (!n || cats.includes(n)) return;
  const i = cats.indexOf("Other");
  cats.splice(i < 0 ? cats.length : i, 0, n);
  await setMeta("categories", cats);
}

/** Removes a category; its transactions move to "Other" and its budget is removed. */
export async function removeCategory(name: string): Promise<void> {
  if (name === "Income" || name === "Other") return;
  const c = await context(), now = c.now();
  const cats = (await meta("categories", [...DEFAULT_CATEGORIES])).filter((x) => x !== name);
  await setMeta("categories", cats);
  await db.transactions.filter((t) => t.category === name).modify({ category: "Other", updatedAt: now });
  await db.budgets.where("category").equals(name).modify({ deleted: true, updatedAt: now });
}

/** Sets a monthly limit; 0 or less removes it. */
export async function setBudget(category: string, amount: number): Promise<void> {
  const c = await context(), now = c.now();
  const existing = (await db.budgets.where("category").equals(category).toArray()).find((b) => !b.deleted);
  if (existing) await db.budgets.update(existing.id, amount > 0 ? { amount: round2(amount), updatedAt: now } : { deleted: true, updatedAt: now });
  else if (amount > 0) await db.budgets.put({ id: c.newId(), ownerId: c.ownerId, updatedAt: now, category, amount: round2(amount) });
}

export async function setTransferWindow(days: number): Promise<void> {
  await setMeta("settings", { ...(await meta("settings", {})), transferWindowDays: days });
}

/* -------------------------------- plan -------------------------------- */

export async function addPlanned(input: Omit<PlannedItem, "id" | "ownerId" | "updatedAt">): Promise<void> {
  const c = await context();
  await db.planned.put({ ...input, id: c.newId(), ownerId: c.ownerId, updatedAt: c.now() });
}

export async function deletePlanned(id: string): Promise<void> {
  await db.planned.update(id, { deleted: true, updatedAt: (await context()).now() });
}

/** Creates the real transactions for a plan item. Returns false when there is no account to book it on. */
export async function markPlannedDone(item: PlannedOccurrence, accounts: Account[]): Promise<boolean> {
  const from = accounts.find((a) => a.id === item.accountId) ?? accounts.find((a) => a.type === "bank") ?? accounts[0];
  if (!from) return false;
  const to = accounts.find((a) => a.id === item.toAccountId);
  await db.transactions.bulkPut(transactionsForPlannedPayment(item, from, to, plannedPaymentDate(item, todayISO()), await context()));
  return true;
}

/* ------------------------ investments and loans ------------------------ */

export async function setInvestmentValue(acc: Account, transactions: Transaction[], value: number): Promise<void> {
  const t = coreSetValue(acc, transactions, value, todayISO(), await context());
  if (t) await db.transactions.put(t);
}

export async function setLoanBalance(acc: Account, transactions: Transaction[], owed: number): Promise<void> {
  const t = coreSetLoan(acc, transactions, owed, todayISO(), await context());
  if (t) await db.transactions.put(t);
}

/* ------------------------------ backup ------------------------------ */

export interface Backup {
  app: "budget-tracker";
  version: 1;
  exportedAt: string;
  accounts: Account[];
  transactions: Transaction[];
  budgets: BudgetData["budgets"];
  planned: PlannedItem[];
  meta: MetaRow[];
}

/** Everything, including soft-deleted records, so a restore keeps deletes. */
export async function exportBackup(): Promise<Backup> {
  return {
    app: "budget-tracker", version: 1, exportedAt: new Date().toISOString(),
    accounts: await db.accounts.toArray(), transactions: await db.transactions.toArray(),
    budgets: await db.budgets.toArray(), planned: await db.planned.toArray(),
    meta: (await db.meta.toArray()).filter((m) => m.key !== "ownerId" && m.key !== "sync"),
  };
}

/** Replaces this device's data with a backup. */
export async function restoreBackup(b: Backup): Promise<void> {
  if (b?.app !== "budget-tracker") throw new Error("This file isn't a Budget Tracker backup.");
  await db.transaction("rw", [db.accounts, db.transactions, db.budgets, db.planned, db.meta], async () => {
    await Promise.all([db.accounts.clear(), db.transactions.clear(), db.budgets.clear(), db.planned.clear()]);
    await db.meta.where("key").notEqual("ownerId").delete();
    await db.accounts.bulkPut(b.accounts ?? []);
    await db.transactions.bulkPut(b.transactions ?? []);
    await db.budgets.bulkPut(b.budgets ?? []);
    await db.planned.bulkPut(b.planned ?? []);
    await db.meta.bulkPut(b.meta ?? []);
  });
}

export async function wipeAll(): Promise<void> {
  await db.transaction("rw", [db.accounts, db.transactions, db.budgets, db.planned, db.meta], async () => {
    await Promise.all([db.accounts.clear(), db.transactions.clear(), db.budgets.clear(), db.planned.clear()]);
    await db.meta.where("key").notEqual("ownerId").delete();
  });
}
