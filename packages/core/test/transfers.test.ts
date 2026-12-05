import { describe, expect, it } from "vitest";
import { confirmTransfer, detectTransfers, pairKey, unmarkTransfer } from "../src";
import { testContext, tx } from "./helpers";

describe("detectTransfers", () => {
  const out = tx({ id: "o", accountId: "bank", date: "2026-12-01", amount: -200 });
  const near = tx({ id: "near", accountId: "sav", date: "2026-12-02", amount: 200 });
  const far = tx({ id: "far", accountId: "sav", date: "2026-12-04", amount: 200 });

  it("pairs equal amounts on different accounts within the window, closest date first", () => {
    const s = detectTransfers([far, out, near], { windowDays: 4 });
    expect(s.map((p) => [p.out.id, p.in.id, p.gapDays])).toEqual([["o", "near", 1]]);
  });

  it("allows up to 2 cents difference", () => {
    expect(detectTransfers([out, { ...near, amount: 200.02 }], { windowDays: 4 })).toHaveLength(1);
    expect(detectTransfers([out, { ...near, amount: 200.05 }], { windowDays: 4 })).toHaveLength(0);
  });

  it("ignores same account, outside the window, rejected, confirmed, valuations and deleted", () => {
    const w = { windowDays: 4 };
    expect(detectTransfers([out, { ...near, accountId: "bank" }], w)).toEqual([]);
    expect(detectTransfers([out, { ...near, date: "2026-12-06" }], w)).toEqual([]);
    expect(detectTransfers([out, near], { ...w, rejectedPairs: [pairKey("o", "near")] })).toEqual([]);
    expect(detectTransfers([out, { ...near, isTransfer: true }], w)).toEqual([]);
    expect(detectTransfers([out, { ...near, isValuation: true }], w)).toEqual([]);
    expect(detectTransfers([out, { ...near, deleted: true }], w)).toEqual([]);
  });

  it("uses each incoming transaction once", () => {
    const out2 = tx({ id: "o2", accountId: "bank", date: "2026-12-01", amount: -200 });
    const s = detectTransfers([out, out2, near, far], { windowDays: 4 });
    expect(s.map((p) => p.in.id).sort()).toEqual(["far", "near"]);
  });
});

describe("confirm and unmark", () => {
  it("marks both halves with a shared pair id and clears review, then unmarks both", () => {
    const ctx = testContext();
    const o = tx({ id: "o", accountId: "bank", date: "2026-12-01", amount: -50 });
    const i = tx({ id: "i", accountId: "sav", date: "2026-12-01", amount: 50, review: "Money in: income, a refund or a transfer?" });
    const [a, b] = confirmTransfer(o, i, ctx);
    expect(a.isTransfer && b.isTransfer).toBe(true);
    expect(a.transferPairId).toBe(b.transferPairId);
    expect(b.review).toBe("");
    expect(b.updatedAt).toBe(ctx.now());
    const changed = unmarkTransfer([a, b, tx({ accountId: "x", date: "2026-12-01", amount: 1 })], "o", ctx);
    expect(changed.map((t) => [t.id, t.isTransfer, t.transferPairId])).toEqual([["o", false, null], ["i", false, null]]);
    expect(unmarkTransfer([a, b], "missing", ctx)).toEqual([]);
  });
});
