import Dexie, { type Table } from "dexie";
import type { Account, Budget, PlannedItem, Transaction } from "@budget/core";

/** Small settings rows (owner id, categories, rejected transfer pairs, settings), each with its own change time. */
export interface MetaRow {
  key: "ownerId" | "categories" | "rejectedPairs" | "settings" | "sync";
  value: unknown;
  updatedAt: string;
}

/**
 * The device's local copy of the budget. Everything works offline from here;
 * storage adapters (Google Sheets, OneDrive, NAS) will sync it later.
 */
export class BudgetDB extends Dexie {
  accounts!: Table<Account, string>;
  transactions!: Table<Transaction, string>;
  budgets!: Table<Budget, string>;
  planned!: Table<PlannedItem, string>;
  meta!: Table<MetaRow, string>;

  constructor(name = "budget-tracker") {
    super(name);
    this.version(1).stores({
      accounts: "id, updatedAt",
      transactions: "id, accountId, date, updatedAt, transferPairId, plannedId",
      budgets: "id, category, updatedAt",
      planned: "id, updatedAt",
      meta: "key",
    });
  }
}

export let db = new BudgetDB();

/** Tests swap in a fresh database. */
export function setDatabase(next: BudgetDB): void {
  db = next;
}
