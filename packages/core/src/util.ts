import type { ISODate, MonthKey } from "./model";

/**
 * Round to cents, half away from zero, ignoring binary float noise
 * (12.345 * 100 is 1234.4999999999998, which plain Math.round would round down).
 */
export const round2 = (n: number): number => {
  const r = Math.round(Number((Math.abs(n) * 100).toPrecision(15))) / 100;
  return n < 0 ? -r : r;
};
export const pad2 = (n: number): string => String(n).padStart(2, "0");
export const isoOf = (y: number, m: number, d: number): ISODate => `${y}-${pad2(m)}-${pad2(d)}`;
export const monthKey = (iso: ISODate): MonthKey => iso.slice(0, 7);
export const daysInMonth = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Whole days since 1970-01-01 for an ISO date, independent of time zone. */
export const dayNumber = (iso: ISODate): number =>
  Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;

export const monthEnd = (mk: MonthKey): ISODate => {
  const y = +mk.slice(0, 4), m = +mk.slice(5, 7);
  return isoOf(y, m, daysInMonth(y, m));
};

/** Shift a month key by n months (n may be negative). */
export const addMonths = (mk: MonthKey, n: number): MonthKey => {
  const total = +mk.slice(0, 4) * 12 + (+mk.slice(5, 7) - 1) + n;
  return `${Math.floor(total / 12)}-${pad2((total % 12) + 1)}`;
};

/** Months from `from` to `to` (positive when `to` is later). */
export const monthsBetween = (from: MonthKey, to: MonthKey): number =>
  (+to.slice(0, 4) - +from.slice(0, 4)) * 12 + (+to.slice(5, 7) - +from.slice(5, 7));

/** The last n months ending with `current`, oldest first. */
export const lastMonths = (current: MonthKey, n: number): MonthKey[] =>
  Array.from({ length: n }, (_, i) => addMonths(current, i - (n - 1)));

/**
 * Parse an amount the way banks write them: "1 234,56", "1,234.56", "-12.30",
 * "12.30-", "(12.30)", "€ 5", "5 EUR". Returns NaN when it isn't a number.
 */
export function parseNumber(s: unknown): number {
  if (s == null) return NaN;
  let x = String(s).replace(/[€\s ]/g, "").replace(/EUR/i, "");
  if (!x) return NaN;
  let neg = false;
  if (/^\(.*\)$/.test(x)) { neg = true; x = x.slice(1, -1); }
  if (x.endsWith("-")) { neg = true; x = x.slice(0, -1); }
  if (x.lastIndexOf(",") > x.lastIndexOf(".")) x = x.replace(/\./g, "").replace(",", ".");
  else x = x.replace(/,/g, "");
  if (!/^[+-]?\d*\.?\d+$/.test(x)) return NaN;
  const n = parseFloat(x);
  return neg ? -Math.abs(n) : n;
}

/** Accepts YYYY-MM-DD (or / .) and DD.MM.YYYY (or / -). Returns null when invalid. */
export function parseDate(s: unknown): ISODate | null {
  if (s == null) return null;
  const t = String(s).trim();
  let y: number, mo: number, d: number;
  let m = t.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  if (m) [y, mo, d] = [+m[1]!, +m[2]!, +m[3]!];
  else if ((m = t.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})/))) [d, mo, y] = [+m[1]!, +m[2]!, +m[3]!];
  else return null;
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return isoOf(y, mo, d);
}

/** Lower-case and strip accents, for matching Latvian/Estonian headers and text. */
export const normalize = (s: string): string =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
