/**
 * Data model shared by every app version and storage backend.
 *
 * Every stored record carries:
 *  - `id`        stable, unique across devices
 *  - `ownerId`   the user who owns it (household sharing is added later:
 *                a main account decides what other members may see)
 *  - `updatedAt` ISO timestamp; sync keeps the newer copy of a record
 *  - `deleted`   soft-delete marker, so deletes sync like any other change
 */

export type ISODate = string; // "2026-12-05"
export type ISODateTime = string; // "2026-12-05T23:01:32.000Z"
export type MonthKey = string; // "2026-12"

export interface SyncedRecord {
  id: string;
  ownerId: string;
  updatedAt: ISODateTime;
  deleted?: boolean;
}

export const ACCOUNT_TYPES = ["bank", "savings", "cash", "credit", "investment", "loan"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export interface Account extends SyncedRecord {
  name: string;
  type: AccountType;
  /** Balance before the first transaction. Loans and card debt are negative. */
  startingBalance: number;
  order?: number;
  /** Loans: principal repaid each month. */
  monthlyPrincipal?: number;
  /** Loans: interest paid each month. */
  monthlyInterest?: number;
  /** Loans: last month of the term, "YYYY-MM". */
  endDate?: MonthKey;
}

export interface Transaction extends SyncedRecord {
  accountId: string;
  date: ISODate;
  description: string;
  /** Positive = money in, negative = money out. */
  amount: number;
  category: string;
  /** Confirmed move between the user's own accounts; never income or expense. */
  isTransfer: boolean;
  transferPairId?: string | null;
  /** Market value or lender balance update; changes the balance, never income or expense. */
  isValuation?: boolean;
  /** Set when this transaction fulfils a monthly plan item. */
  plannedId?: string;
  /** Why it needs a look in the review queue; empty or missing = reviewed. */
  review?: string;
  createdAt?: ISODateTime;
}

export interface Budget extends SyncedRecord {
  category: string;
  /** Monthly limit in EUR. */
  amount: number;
}

export interface PlannedItem extends SyncedRecord {
  kind: "income" | "expense";
  name: string;
  amount: number;
  category: string;
  /** Account it is paid from or into; empty = any. */
  accountId?: string;
  /** Loan or investment account the payment goes into. */
  toAccountId?: string;
  /** Day of month it is due (clamped to the month's length). */
  day: number;
  repeat: "monthly" | "once";
  /** For `once` items: the month it belongs to. */
  month?: MonthKey;
}

export interface Settings {
  /** Max days between the two halves of a transfer. */
  transferWindowDays: number;
}

/** Everything one budget holds. Apps keep this in IndexedDB; adapters sync it. */
export interface BudgetData {
  accounts: Account[];
  transactions: Transaction[];
  budgets: Budget[];
  planned: PlannedItem[];
  categories: string[];
  /** "outId|inId" pairs the user said are not transfers. */
  rejectedPairs: string[];
  settings: Settings;
}

export const DEFAULT_CATEGORIES = [
  "Income",
  "Housing",
  "Groceries",
  "Eating out",
  "Transport",
  "Utilities",
  "Health",
  "Shopping",
  "Entertainment",
  "Investments",
  "Loan payments",
  "Fees & charges",
  "Other",
];

export const DEFAULT_SETTINGS: Settings = { transferWindowDays: 4 };

export function emptyBudgetData(): BudgetData {
  return {
    accounts: [],
    transactions: [],
    budgets: [],
    planned: [],
    categories: [...DEFAULT_CATEGORIES],
    rejectedPairs: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

/** Injected so the core stays deterministic and testable. */
export interface Context {
  ownerId: string;
  now: () => ISODateTime;
  newId: () => string;
}

export function defaultContext(ownerId: string): Context {
  // Browsers and Node 19+ both provide crypto.randomUUID.
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  return {
    ownerId,
    now: () => new Date().toISOString(),
    newId: () => c?.randomUUID?.() ?? Math.random().toString(36).slice(2, 10) + Date.now().toString(36),
  };
}

/** Records that are not soft-deleted. */
export const live = <T extends SyncedRecord>(xs: readonly T[]): T[] => xs.filter((x) => !x.deleted);
