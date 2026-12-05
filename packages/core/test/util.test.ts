import { describe, expect, it } from "vitest";
import { addMonths, round2, lastMonths, monthEnd, monthsBetween, parseDate, parseNumber } from "../src";

describe("parseNumber", () => {
  it.each([
    ["12.34", 12.34], ["12,34", 12.34], ["-12,34", -12.34], ["1 234,56", 1234.56], ["1.234,56", 1234.56],
    ["1,234.56", 1234.56], ["12.30-", -12.3], ["(12.30)", -12.3], ["€ 5", 5], ["5 EUR", 5], ["+7", 7],
    ["1 000,00", 1000],
  ])("%s → %s", (s, n) => expect(parseNumber(s)).toBe(n));
  it.each(["", "abc", "12abc", null, undefined, "1.234.567"])("%s → NaN", (s) => expect(parseNumber(s)).toBeNaN());
});

describe("parseDate", () => {
  it.each([
    ["2026-03-05", "2026-03-05"], ["2026/3/5", "2026-03-05"], ["05.03.2026", "2026-03-05"], ["5/3/2026", "2026-03-05"],
    ["2026-03-05 14:22:01", "2026-03-05"], ["29.02.2024", "2024-02-29"],
  ])("%s → %s", (s, d) => expect(parseDate(s)).toBe(d));
  it.each(["", "31.02.2026", "29.02.2025", "2026-13-01", "yesterday", null])("%s → null", (s) => expect(parseDate(s)).toBeNull());
});

describe("months", () => {
  it("adds and counts months across years", () => {
    expect(addMonths("2026-11", 3)).toBe("2027-02");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(monthsBetween("2026-12", "2030-04")).toBe(40);
    expect(lastMonths("2026-02", 3)).toEqual(["2025-12", "2026-01", "2026-02"]);
    expect(monthEnd("2024-02")).toBe("2024-02-29");
  });
});

describe("round2", () => {
  it.each([[12.345, 12.35], [-12.345, -12.35], [1.005, 1.01], [-0.5 / 100, -0.01], [0.1 + 0.2, 0.3], [2, 2], [-0, 0]])("%s → %s", (a, b) => expect(round2(a)).toBe(b));
});
