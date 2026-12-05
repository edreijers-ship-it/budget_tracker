import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES, autoCategory, reviewQueue } from "../src";
import { tx } from "./helpers";

describe("autoCategory", () => {
  it.each([
    ["RIMI HIPERMARKETS", -5, "Groceries"], ["Wolt order", -12, "Eating out"], ["CIRCLE K", -40, "Transport"],
    ["Latvenergo rēķins", -30, "Utilities"], ["Mēneša apkalpošanas maksa", -2, "Fees & charges"], ["Card annual fee", -25, "Fees & charges"],
    ["Netflix", -11, "Entertainment"], ["Random shop", -3, "Shopping"], ["Unknown merchant", -3, "Other"], ["Anything", 10, "Income"],
  ])("%s %s → %s", (d, a, c) => expect(autoCategory(d, a, DEFAULT_CATEGORIES)).toBe(c));

  it("only returns categories the user still has", () => {
    expect(autoCategory("Rimi", -5, ["Income", "Other"])).toBe("Other");
  });
});

describe("reviewQueue", () => {
  it("lists flagged, non-deleted transactions oldest first", () => {
    const q = reviewQueue([
      tx({ id: "b", accountId: "a", date: "2026-12-03", amount: -1, review: "x" }),
      tx({ id: "a", accountId: "a", date: "2026-12-01", amount: -1, review: "y" }),
      tx({ id: "c", accountId: "a", date: "2026-12-02", amount: -1 }),
      tx({ id: "d", accountId: "a", date: "2026-12-02", amount: -1, review: "z", deleted: true }),
    ]);
    expect(q.map((t) => t.id)).toEqual(["a", "b"]);
  });
});
