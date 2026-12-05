import type { SyncedRecord } from "./model";

/**
 * Last-writer-wins merge for one record type, used by every storage adapter.
 * For each id the copy with the later `updatedAt` wins; on a tie the incoming
 * copy wins so that a re-pull converges. Soft-deleted records are kept so the
 * delete reaches every device.
 */
export function mergeRecords<T extends SyncedRecord>(local: readonly T[], incoming: readonly T[]): T[] {
  const byId = new Map<string, T>();
  for (const r of local) byId.set(r.id, r);
  for (const r of incoming) {
    const cur = byId.get(r.id);
    if (!cur || r.updatedAt >= cur.updatedAt) byId.set(r.id, r);
  }
  return [...byId.values()];
}

/** Records changed after `since` (all of them when `since` is null): what a device pushes. */
export function changedSince<T extends SyncedRecord>(records: readonly T[], since: string | null): T[] {
  return since == null ? records.slice() : records.filter((r) => r.updatedAt > since);
}

/** Replace records by id (or add them), e.g. after confirming a transfer. */
export function upsert<T extends { id: string }>(records: readonly T[], changed: readonly T[]): T[] {
  const ch = new Map(changed.map((r) => [r.id, r]));
  const out = records.map((r) => ch.get(r.id) ?? r);
  const have = new Set(records.map((r) => r.id));
  for (const r of changed) if (!have.has(r.id)) out.push(r);
  return out;
}
