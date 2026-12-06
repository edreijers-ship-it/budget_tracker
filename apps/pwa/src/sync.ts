import type { Table } from "dexie";
import { useSyncExternalStore } from "react";
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS, type Settings, type SyncBase, type SyncedRecord, emptyBase, planSync } from "@budget/core";
import { db } from "./db";
import { type SheetsApi, SignInNeeded } from "./google";
import { context } from "./store";

/** Stored under meta "sync" while this device syncs with a spreadsheet. */
export interface SyncConfig {
  spreadsheetId: string;
  title: string;
  base: SyncBase;
  lastSyncAt?: string;
}

export async function syncConfig(): Promise<SyncConfig | null> {
  return ((await db.meta.get("sync"))?.value as SyncConfig | undefined) ?? null;
}
async function saveConfig(c: SyncConfig) {
  await db.meta.put({ key: "sync", value: c, updatedAt: new Date().toISOString() });
}

/** Starts syncing with a spreadsheet. The first sync merges this device's data with the sheet's. */
export async function connectSheet(spreadsheetId: string, title: string): Promise<void> {
  await saveConfig({ spreadsheetId, title, base: emptyBase() });
}
export async function disconnectSheet(): Promise<void> {
  await db.meta.delete("sync");
}

export interface SyncResult { pulled: number; pushed: number; conflicts: number }

let applying = false;

/**
 * One sync round: read the sheet, merge with this device, write the sheet, then store
 * what came from the sheet. Records edited on this device while the round ran are left
 * alone; the next round sends them.
 */
export async function syncOnce(api: SheetsApi): Promise<SyncResult> {
  const cfg = await syncConfig();
  if (!cfg) throw new Error("Not connected to a spreadsheet.");
  const ctx = await context();

  const [accounts, transactions, budgets, planned, cats, rejected, settings] = await Promise.all([
    db.accounts.toArray(), db.transactions.toArray(), db.budgets.toArray(), db.planned.toArray(),
    db.meta.get("categories"), db.meta.get("rejectedPairs"), db.meta.get("settings"),
  ]);
  const seen = new Map<string, string>();
  for (const r of [...accounts, ...transactions, ...budgets, ...planned]) seen.set(r.id, r.updatedAt);
  const metaSeen = JSON.stringify([cats?.updatedAt, rejected?.updatedAt, settings?.updatedAt]);
  const s = { ...DEFAULT_SETTINGS, ...((settings?.value as Partial<Settings>) ?? {}) };

  const tabs = await api.readTabs(cfg.spreadsheetId);
  const plan = planSync({
    accounts, transactions, budgets, planned,
    settings: { categories: (cats?.value as string[]) ?? [...DEFAULT_CATEGORIES], rejectedPairs: (rejected?.value as string[]) ?? [], transferWindowDays: s.transferWindowDays },
  }, tabs, cfg.base, ctx);
  await api.write(cfg.spreadsheetId, plan.write);

  applying = true;
  try {
    await db.transaction("rw", [db.accounts, db.transactions, db.budgets, db.planned, db.meta], async () => {
      const fresh = async <T extends SyncedRecord>(table: Table<T, string>, list: T[]) => {
        const cur = await table.bulkGet(list.map((r) => r.id));
        const keep = list.filter((_, i) => cur[i]?.updatedAt === seen.get(list[i]!.id)); // untouched since we read them
        if (keep.length) await table.bulkPut(keep);
      };
      await fresh(db.accounts, plan.local.accounts);
      await fresh(db.transactions, plan.local.transactions);
      await fresh(db.budgets, plan.local.budgets);
      await fresh(db.planned, plan.local.planned);
      const ls = plan.local.settings;
      const nowMeta = await Promise.all([db.meta.get("categories"), db.meta.get("rejectedPairs"), db.meta.get("settings")]);
      if (ls && JSON.stringify(nowMeta.map((m) => m?.updatedAt)) === metaSeen) {
        const at = ctx.now();
        await db.meta.bulkPut([
          { key: "categories", value: ls.categories, updatedAt: at },
          { key: "rejectedPairs", value: ls.rejectedPairs, updatedAt: at },
          { key: "settings", value: { ...s, transferWindowDays: ls.transferWindowDays }, updatedAt: at },
        ]);
      }
      const latest = (await db.meta.get("sync"))?.value as SyncConfig | undefined;
      if (latest?.spreadsheetId === cfg.spreadsheetId) await db.meta.put({ key: "sync", value: { ...latest, base: plan.base, lastSyncAt: ctx.now() }, updatedAt: ctx.now() });
    });
  } finally {
    applying = false;
  }
  return plan.stats;
}

/* ------------------------------ background engine ------------------------------ */

export type SyncStatus =
  | { state: "off" }
  | { state: "syncing"; lastSyncAt?: string }
  | { state: "ok"; lastSyncAt: string; last: SyncResult }
  | { state: "offline"; lastSyncAt?: string }
  | { state: "signin"; message: string; lastSyncAt?: string }
  | { state: "error"; message: string; lastSyncAt?: string };

let status: SyncStatus = { state: "off" };
const listeners = new Set<() => void>();
const setStatus = (s: SyncStatus) => { status = s; listeners.forEach((l) => l()); };
export const useSyncStatus = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => status);

/**
 * Keeps one device in step with its spreadsheet: syncs on start, a few seconds after
 * local changes, every minute while the app is open, and when the connection returns.
 */
export class SyncEngine {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private stopFns: (() => void)[] = [];

  constructor(private api: SheetsApi, private opts: { debounceMs?: number; intervalMs?: number } = {}) {}

  async start() {
    this.stop();
    if (!(await syncConfig())) { setStatus({ state: "off" }); return; }
    const onChange = () => { if (!applying) this.soon(); };
    const isSyncRow = (...a: unknown[]) => a.some((x) => x === "sync" || (x as { key?: string } | undefined)?.key === "sync");
    for (const t of [db.accounts, db.transactions, db.budgets, db.planned, db.meta] as Table<unknown, string>[]) {
      for (const ev of ["creating", "updating", "deleting"] as const) {
        // Dexie hooks see every write; the "sync" bookkeeping row and our own writes are ignored.
        const f = (...a: unknown[]) => { if (!(t === (db.meta as unknown) && isSyncRow(...a))) onChange(); };
        t.hook(ev as "creating", f as never);
        this.stopFns.push(() => t.hook(ev as "creating").unsubscribe(f as never));
      }
    }
    const online = () => this.now();
    const visible = () => document.visibilityState === "visible" && this.now();
    addEventListener("online", online);
    document.addEventListener("visibilitychange", visible);
    const iv = setInterval(() => document.visibilityState === "visible" && this.now(), this.opts.intervalMs ?? 60_000);
    this.stopFns.push(() => { removeEventListener("online", online); document.removeEventListener("visibilitychange", visible); clearInterval(iv); });
    await this.now();
  }

  stop() {
    this.stopFns.forEach((f) => f()); this.stopFns = [];
    if (this.timer) clearTimeout(this.timer);
  }

  /** Sync a few seconds from now (changes arriving meanwhile are sent together). */
  soon() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.now(), this.opts.debounceMs ?? 2500);
  }

  /** Sync now; if a round is already running, run one more after it. */
  async now(): Promise<void> {
    if (this.running) { this.again = true; return this.running; }
    this.running = this.round().finally(() => { this.running = null; if (this.again) { this.again = false; void this.now(); } });
    return this.running;
  }

  private async round() {
    const cfg = await syncConfig();
    if (!cfg) return setStatus({ state: "off" });
    const prev = cfg.lastSyncAt;
    if (!navigator.onLine) return setStatus({ state: "offline", lastSyncAt: prev });
    setStatus({ state: "syncing", lastSyncAt: prev });
    try {
      const last = await syncOnce(this.api);
      setStatus({ state: "ok", lastSyncAt: new Date().toISOString(), last });
    } catch (e) {
      if (e instanceof SignInNeeded) setStatus({ state: "signin", message: e.message, lastSyncAt: prev });
      else if (!navigator.onLine || e instanceof TypeError) setStatus({ state: "offline", lastSyncAt: prev });
      else setStatus({ state: "error", message: (e as Error).message, lastSyncAt: prev });
    }
  }
}
