/**
 * Google Sheets storage format, shared with the v1 Claude app.
 *
 * The sheet keeps exactly the layout v1 writes (tabs Transactions, Accounts,
 * Planned, Budgets, Settings), so both apps can use the same spreadsheet. v1
 * rewrites whole tabs and drops rows, so nothing here relies on extra columns
 * or row positions staying put. Instead sync is a three-way merge: each side is
 * compared with the copy both agreed on at the last sync (the "base").
 */
import type { Account, BudgetData, Budget, Context, PlannedItem, SyncedRecord, Transaction } from "./model";
import { ACCOUNT_TYPES, DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from "./model";
import { parseDate, parseNumber, round2 } from "./util";

export type Cell = string | number | boolean | null | undefined;
export type Row = Cell[];

export const TABS = {
  Transactions: { lastCol: "M", header: ["id", "date", "description", "amount", "category", "accountId", "isTransfer", "transferPairId", "createdAt", "deleted", "isValuation", "plannedId", "reviewReason"] },
  Accounts: { lastCol: "I", header: ["id", "name", "type", "startingBalance", "order", "deleted", "monthlyPrincipal", "monthlyInterest", "endDate"] },
  Planned: { lastCol: "K", header: ["id", "name", "kind", "amount", "category", "accountId", "dayOfMonth", "repeat", "month", "deleted", "toAccountId"] },
  Budgets: { lastCol: "B", header: ["category", "monthlyBudget"] },
  Settings: { lastCol: "B", header: ["key", "value"] },
} as const;
export type TabName = keyof typeof TABS;
export const TAB_NAMES = Object.keys(TABS) as TabName[];

/** Rows of each tab, header row included, as read with UNFORMATTED_VALUE. */
export type SheetTabs = Record<TabName, Row[]>;

const str = (v: Cell): string => (v == null ? "" : String(v).trim());
const isTrue = (v: Cell): boolean => v === true || str(v).toUpperCase() === "TRUE";
const num = (v: Cell): number => (typeof v === "number" ? v : parseNumber(v));
const optNum = (v: Cell): number | undefined => { const n = num(v); return isNaN(n) ? undefined : n; };

/* ------------------------------- codecs ------------------------------- */
// encode*: record -> row of raw values. decode*: row -> record fields (null = not a usable row).
// Canonical comparison is JSON of encode(decode(row)), so formatting differences don't count as changes.

type TxFields = Omit<Transaction, keyof SyncedRecord>;
export function encodeTx(t: TxFields & { id: string; deleted?: boolean }): Row {
  return [t.id, t.date, t.description, round2(t.amount), t.category, t.accountId, !!t.isTransfer, t.transferPairId ?? "",
    t.createdAt ?? "", !!t.deleted, !!t.isValuation, t.plannedId ?? "", t.review ?? ""];
}
export function decodeTx(r: Row): (TxFields & { id: string; deleted: boolean }) | null {
  const id = str(r[0]), date = parseDate(str(r[1])), amount = num(r[3]);
  if (!id || !date || isNaN(amount)) return null;
  const t: TxFields & { id: string; deleted: boolean } = {
    id, date, description: str(r[2]), amount: round2(amount), category: str(r[4]) || "Other", accountId: str(r[5]),
    isTransfer: isTrue(r[6]), transferPairId: str(r[7]) || null, deleted: isTrue(r[9]),
  };
  if (str(r[8])) t.createdAt = str(r[8]);
  if (isTrue(r[10])) t.isValuation = true;
  if (str(r[11])) t.plannedId = str(r[11]);
  if (str(r[12])) t.review = str(r[12]);
  return t;
}

type AccFields = Omit<Account, keyof SyncedRecord>;
export function encodeAccount(a: AccFields & { id: string }): Row {
  return [a.id, a.name, a.type, round2(a.startingBalance), a.order ?? 0, false, a.monthlyPrincipal ?? "", a.monthlyInterest ?? "", a.endDate ?? ""];
}
export function decodeAccount(r: Row): (AccFields & { id: string; deleted: boolean }) | null {
  const id = str(r[0]);
  if (!id) return null;
  const type = str(r[2]) as Account["type"];
  const a: AccFields & { id: string; deleted: boolean } = {
    id, name: str(r[1]) || "Account", type: ACCOUNT_TYPES.includes(type) ? type : "bank",
    startingBalance: round2(optNum(r[3]) ?? 0), order: optNum(r[4]) ?? 0, deleted: isTrue(r[5]),
  };
  const pr = optNum(r[6]), it = optNum(r[7]), end = str(r[8]).match(/^\d{4}-\d{2}/);
  if (pr != null) a.monthlyPrincipal = pr;
  if (it != null) a.monthlyInterest = it;
  if (end) a.endDate = end[0];
  return a;
}

type PlanFields = Omit<PlannedItem, keyof SyncedRecord>;
export function encodePlanned(x: PlanFields & { id: string }): Row {
  return [x.id, x.name, x.kind, round2(x.amount), x.category, x.accountId ?? "", x.day, x.repeat, x.repeat === "once" ? x.month ?? "" : "", false, x.toAccountId ?? ""];
}
export function decodePlanned(r: Row): (PlanFields & { id: string; deleted: boolean }) | null {
  const id = str(r[0]);
  if (!id) return null;
  const repeat = str(r[7]) === "once" ? "once" : "monthly";
  const x: PlanFields & { id: string; deleted: boolean } = {
    id, name: str(r[1]), kind: str(r[2]) === "income" ? "income" : "expense", amount: round2(Math.abs(optNum(r[3]) ?? 0)),
    category: str(r[4]) || "Other", accountId: str(r[5]), day: Math.min(31, Math.max(1, optNum(r[6]) ?? 1)), repeat,
    toAccountId: str(r[10]), deleted: isTrue(r[9]),
  };
  if (repeat === "once" && str(r[8])) x.month = str(r[8]);
  return x;
}

export interface SheetSettings {
  categories: string[];
  rejectedPairs: string[];
  transferWindowDays: number;
}
export function encodeSettings(s: SheetSettings): Row[] {
  return [["schemaVersion", 1], ["categories", JSON.stringify(s.categories)], ["rejectedPairs", JSON.stringify(s.rejectedPairs)], ["transferWindowDays", s.transferWindowDays]];
}
export function decodeSettings(rows: Row[]): SheetSettings | null {
  const kv = new Map(rows.filter((r) => str(r[0])).map((r) => [str(r[0]), r[1]]));
  if (!kv.size) return null;
  const json = <T>(v: Cell, ok: (x: unknown) => x is T, d: T): T => { try { const x = JSON.parse(str(v)); return ok(x) ? x : d; } catch { return d; } };
  const strArr = (x: unknown): x is string[] => Array.isArray(x) && x.every((y) => typeof y === "string");
  return {
    categories: json(kv.get("categories"), (x): x is string[] => strArr(x) && x.length > 0, [...DEFAULT_CATEGORIES]),
    rejectedPairs: json(kv.get("rejectedPairs"), strArr, []),
    transferWindowDays: optNum(kv.get("transferWindowDays")) || DEFAULT_SETTINGS.transferWindowDays,
  };
}

/* ------------------------------- merge ------------------------------- */

/** Canonical form of each record by key; null = deleted or absent. */
export type Snapshot = Record<string, string | null>;

export interface MergeOutcome<K extends string> {
  /** Value to keep for every key (null = deleted). */
  result: Map<K, string | null>;
  /** Keys whose local copy must take the remote value. */
  takeRemote: K[];
  /** True when the sheet differs from the result and must be written. */
  pushNeeded: boolean;
  /** Keys changed differently on both sides since the last sync (local copy kept). */
  conflicts: K[];
}

/**
 * Three-way merge of canonical rows. A side "changed" a key when it differs from
 * the base. One side changed: take it. Both changed the same way: fine. Both
 * changed differently: keep the local copy, unless local deleted it and the sheet
 * edited it, in which case the edit is kept so no data is lost.
 */
export function threeWayMerge<K extends string>(local: Map<K, string | null>, remote: Map<K, string | null>, base: Snapshot): MergeOutcome<K> {
  const keys = new Set<K>([...local.keys(), ...remote.keys(), ...(Object.keys(base) as K[])]);
  const result = new Map<K, string | null>(), takeRemote: K[] = [], conflicts: K[] = [];
  let pushNeeded = false;
  for (const k of keys) {
    const l = local.get(k) ?? null, r = remote.get(k) ?? null, b = base[k] ?? null;
    let v: string | null;
    if (l === r) v = l;
    else if (l === b) { v = r; takeRemote.push(k); }
    else if (r === b) v = l;
    else {
      conflicts.push(k);
      if (l === null) { v = r; takeRemote.push(k); } else v = l;
    }
    result.set(k, v);
    if (v !== r) pushNeeded = true;
  }
  return { result, takeRemote, pushNeeded, conflicts };
}

/* ------------------------------ planning ------------------------------ */

export interface SyncBase {
  tx: Snapshot;
  acc: Snapshot;
  plan: Snapshot;
  bud: Snapshot;
  set: Snapshot;
}
export const emptyBase = (): SyncBase => ({ tx: {}, acc: {}, plan: {}, bud: {}, set: {} });

/** Every local record, deleted ones included (they carry local deletes). */
export interface LocalAll {
  accounts: Account[];
  transactions: Transaction[];
  budgets: Budget[];
  planned: PlannedItem[];
  settings: SheetSettings;
}

export interface SheetWrite {
  /** Cell ranges to overwrite, e.g. "Transactions!A7:M7". */
  updates: { range: string; values: Row[] }[];
  /** Rows to add at the end of Transactions. */
  appendTransactions: Row[];
  /** Ranges to clear (leftover rows after a tab got shorter). */
  clears: string[];
}

export interface SyncPlan {
  /** Records to store locally (new or changed from the sheet, or marked deleted). */
  local: { accounts: Account[]; transactions: Transaction[]; budgets: Budget[]; planned: PlannedItem[]; settings: SheetSettings | null };
  write: SheetWrite;
  /** What both sides hold after the write; save it for the next sync. */
  base: SyncBase;
  stats: { pulled: number; pushed: number; conflicts: number };
}

const canon = (row: Row | null): string | null => (row ? JSON.stringify(row) : null);
const latest = <T extends SyncedRecord>(xs: T[]): T => xs.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a));

/**
 * Works out a sync: what to store locally and what to write to the sheet.
 * `tabs` is the sheet as just read; `base` is what the last sync left behind.
 */
export function planSync(local: LocalAll, tabs: SheetTabs, base: SyncBase, ctx: Context): SyncPlan {
  const now = ctx.now();
  const stats = { pulled: 0, pushed: 0, conflicts: 0 };
  const write: SheetWrite = { updates: [], appendTransactions: [], clears: [] };
  const stamp = <T extends SyncedRecord>(prev: T | undefined, fields: Omit<T, keyof SyncedRecord>, id: string, deleted: boolean): T =>
    ({ ...(prev ?? {}), ...fields, id, ownerId: prev?.ownerId ?? ctx.ownerId, updatedAt: now, ...(deleted ? { deleted: true } : { deleted: false }) }) as T;
  const body = (t: TabName) => (tabs[t] ?? []).slice(1);

  /* --- transactions: row-by-row updates, appends, deleted flag --- */
  const txLocal = new Map<string, string | null>(), txById = new Map(local.transactions.map((t) => [t.id, t]));
  for (const t of local.transactions) txLocal.set(t.id, t.deleted ? null : canon(encodeTx(t)));
  const txRemote = new Map<string, string | null>(), txRowNum = new Map<string, number>(), txRemoteRec = new Map<string, ReturnType<typeof decodeTx>>();
  body("Transactions").forEach((r, i) => {
    const d = decodeTx(r);
    if (!d) return;
    txRowNum.set(d.id, i + 2);
    txRemoteRec.set(d.id, d);
    txRemote.set(d.id, d.deleted ? null : canon(encodeTx(d)));
  });
  const txm = threeWayMerge(txLocal, txRemote, base.tx);
  const txOut: Transaction[] = [];
  for (const id of txm.takeRemote) {
    const d = txRemoteRec.get(id), prev = txById.get(id);
    if (d && !d.deleted) { const { deleted: _, ...f } = d; txOut.push(stamp(prev, f, id, false)); }
    else if (prev && !prev.deleted) txOut.push({ ...prev, deleted: true, updatedAt: now });
  }
  for (const [id, v] of txm.result) {
    const r = txRemote.get(id) ?? null;
    if (v === r) continue;
    const row = txRowNum.get(id);
    if (v === null) {
      // deleted locally: flag the row (v1 does the same); absent rows need nothing
      const d = txRemoteRec.get(id);
      if (row && d) { write.updates.push({ range: `Transactions!A${row}:M${row}`, values: [encodeTx({ ...d, deleted: true })] }); stats.pushed++; }
    } else {
      const values = [JSON.parse(v) as Row];
      if (row) write.updates.push({ range: `Transactions!A${row}:M${row}`, values });
      else write.appendTransactions.push(values[0]!);
      stats.pushed++;
    }
  }
  stats.pulled += txm.takeRemote.length;
  stats.conflicts += txm.conflicts.length;

  /* --- small tabs: merged per record, written back as a whole tab --- */
  const rewrite = (tab: TabName, rows: Row[]) => {
    const { lastCol } = TABS[tab], old = body(tab).length;
    if (rows.length) write.updates.push({ range: `${tab}!A2:${lastCol}${rows.length + 1}`, values: rows });
    if (old > rows.length) write.clears.push(`${tab}!A${rows.length + 2}:${lastCol}${old + 1}`);
  };

  // accounts
  const accLocal = new Map<string, string | null>(), accById = new Map(local.accounts.map((a) => [a.id, a]));
  for (const a of local.accounts) accLocal.set(a.id, a.deleted ? null : canon(encodeAccount(a)));
  const accRemote = new Map<string, string | null>(), accRec = new Map<string, NonNullable<ReturnType<typeof decodeAccount>>>();
  for (const r of body("Accounts")) { const a = decodeAccount(r); if (a) { accRec.set(a.id, a); accRemote.set(a.id, a.deleted ? null : canon(encodeAccount(a))); } }
  const am = threeWayMerge(accLocal, accRemote, base.acc);
  const accOut: Account[] = [];
  for (const id of am.takeRemote) {
    const a = accRec.get(id), prev = accById.get(id);
    if (a && !a.deleted) { const { deleted: _, ...f } = a; accOut.push(stamp(prev, f, id, false)); }
    else if (prev && !prev.deleted) accOut.push({ ...prev, deleted: true, updatedAt: now });
  }
  if (am.pushNeeded) rewrite("Accounts", [...am.result.values()].filter((v): v is string => v !== null).map((v) => JSON.parse(v) as Row)
    .sort((a, b) => Number(a[4]) - Number(b[4])));
  stats.pulled += am.takeRemote.length; stats.conflicts += am.conflicts.length; if (am.pushNeeded) stats.pushed++;

  // planned items
  const plLocal = new Map<string, string | null>(), plById = new Map(local.planned.map((p) => [p.id, p]));
  for (const p of local.planned) plLocal.set(p.id, p.deleted ? null : canon(encodePlanned(p)));
  const plRemote = new Map<string, string | null>(), plRec = new Map<string, NonNullable<ReturnType<typeof decodePlanned>>>();
  for (const r of body("Planned")) { const p = decodePlanned(r); if (p) { plRec.set(p.id, p); plRemote.set(p.id, p.deleted ? null : canon(encodePlanned(p))); } }
  const pm = threeWayMerge(plLocal, plRemote, base.plan);
  const plOut: PlannedItem[] = [];
  for (const id of pm.takeRemote) {
    const p = plRec.get(id), prev = plById.get(id);
    if (p && !p.deleted) { const { deleted: _, ...f } = p; plOut.push(stamp(prev, f, id, false)); }
    else if (prev && !prev.deleted) plOut.push({ ...prev, deleted: true, updatedAt: now });
  }
  if (pm.pushNeeded) rewrite("Planned", [...pm.result.values()].filter((v): v is string => v !== null).map((v) => JSON.parse(v) as Row));
  stats.pulled += pm.takeRemote.length; stats.conflicts += pm.conflicts.length; if (pm.pushNeeded) stats.pushed++;

  // budgets, keyed by category
  const byCat = new Map<string, Budget[]>();
  for (const b of local.budgets) byCat.set(b.category, [...(byCat.get(b.category) ?? []), b]);
  const budLocal = new Map<string, string | null>(), budCur = new Map<string, Budget>();
  for (const [cat, list] of byCat) { const b = latest(list); budCur.set(cat, b); budLocal.set(cat, b.deleted || !(b.amount > 0) ? null : canon([cat, round2(b.amount)])); }
  const budRemote = new Map<string, string | null>();
  for (const r of body("Budgets")) { const cat = str(r[0]), v = num(r[1]); if (cat && v > 0) budRemote.set(cat, canon([cat, round2(v)])); }
  const bm = threeWayMerge(budLocal, budRemote, base.bud);
  const budOut: Budget[] = [];
  for (const cat of bm.takeRemote) {
    const v = bm.result.get(cat) ?? null, prev = budCur.get(cat);
    if (v) budOut.push({ ...(prev ?? {}), id: prev?.id ?? ctx.newId(), ownerId: prev?.ownerId ?? ctx.ownerId, updatedAt: now, category: cat, amount: (JSON.parse(v) as Row)[1] as number, deleted: false });
    else if (prev && !prev.deleted) budOut.push({ ...prev, deleted: true, updatedAt: now });
  }
  if (bm.pushNeeded) rewrite("Budgets", [...bm.result.values()].filter((v): v is string => v !== null).map((v) => JSON.parse(v) as Row));
  stats.pulled += bm.takeRemote.length; stats.conflicts += bm.conflicts.length; if (bm.pushNeeded) stats.pushed++;

  // settings, one record
  const setLocal = new Map([["settings", canon([JSON.stringify(local.settings)])]]);
  const rs = decodeSettings(body("Settings"));
  const setRemote = new Map<string, string | null>(rs ? [["settings", canon([JSON.stringify(rs)])]] : []);
  // First sync with a sheet that already has settings: the sheet's categories and settings win.
  const setBase = Object.keys(base.set).length || !rs ? base.set : { settings: setLocal.get("settings") ?? null };
  const sm = threeWayMerge(setLocal, setRemote, setBase);
  let settingsOut: SheetSettings | null = null;
  if (sm.takeRemote.length && rs) settingsOut = rs;
  const finalSettings = sm.result.get("settings");
  if (sm.pushNeeded && finalSettings) rewrite("Settings", encodeSettings(JSON.parse((JSON.parse(finalSettings) as string[])[0]!) as SheetSettings));
  stats.pulled += settingsOut ? 1 : 0; stats.conflicts += sm.conflicts.length; if (sm.pushNeeded) stats.pushed++;

  const snap = (m: Map<string, string | null>): Snapshot => Object.fromEntries([...m].filter(([, v]) => v !== null));
  return {
    local: { accounts: accOut, transactions: txOut, budgets: budOut, planned: plOut, settings: settingsOut },
    write,
    base: { tx: snap(txm.result), acc: snap(am.result), plan: snap(pm.result), bud: snap(bm.result), set: snap(sm.result) },
    stats,
  };
}

/** Header rows for a new or empty spreadsheet. */
export const headerWrites = (): SheetWrite["updates"] =>
  TAB_NAMES.map((t) => ({ range: `${t}!A1:${TABS[t].lastCol}1`, values: [[...TABS[t].header]] }));

/** Shapes local data into what planSync needs. */
export function localAll(data: Pick<BudgetData, "accounts" | "transactions" | "budgets" | "planned" | "categories" | "rejectedPairs" | "settings">): LocalAll {
  return {
    accounts: data.accounts, transactions: data.transactions, budgets: data.budgets, planned: data.planned,
    settings: { categories: data.categories, rejectedPairs: data.rejectedPairs, transferWindowDays: data.settings.transferWindowDays },
  };
}

/** Text cells are written with a leading apostrophe so Sheets keeps them as typed (as v1 does). */
export const toSheetValue = (v: Cell): Cell => (typeof v === "string" && v !== "" ? "'" + v : v ?? "");

/** Applies a SheetWrite to in-memory tabs, the way the Sheets API would. Used by tests and fakes. */
export function applyWriteToTabs(tabs: SheetTabs, w: SheetWrite): SheetTabs {
  const out = Object.fromEntries(TAB_NAMES.map((t) => [t, (tabs[t] ?? []).map((r) => r.slice())])) as SheetTabs;
  const parse = (range: string) => {
    const m = range.match(/^(\w+)!([A-Z]+)(\d+)(?::([A-Z]+)(\d+)?)?$/);
    if (!m) throw new Error("bad range " + range);
    return { tab: m[1] as TabName, row: +m[3]!, endRow: m[5] ? +m[5] : Infinity, width: (m[4] ?? m[2]!).charCodeAt(0) - 64 };
  };
  const unquote = (v: Cell) => (typeof v === "string" && v.startsWith("'") ? v.slice(1) : v);
  for (const u of w.updates) {
    const { tab, row } = parse(u.range);
    u.values.forEach((vals, i) => { const t = out[tab]; while (t.length < row + i) t.push([]); t[row - 1 + i] = vals.map(unquote); });
  }
  for (const c of w.clears) {
    const { tab, row, endRow } = parse(c);
    for (let i = row - 1; i < Math.min(endRow, out[tab].length); i++) out[tab][i] = [];
  }
  const tx = out.Transactions;
  while (tx.length > 1 && !(tx[tx.length - 1] ?? []).some((c) => c !== "" && c != null)) tx.pop();
  for (const r of w.appendTransactions) tx.push(r.map(unquote));
  return out;
}
