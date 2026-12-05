import { normalize, parseNumber, round2 } from "./util";

/** Quote-aware CSV split; supports quoted delimiters, doubled quotes and newlines inside quotes. */
export function splitCSV(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ""));
}

const stripBom = (t: string) => t.replace(/^﻿/, "");

/** Picks the delimiter that splits the header line into the most columns. */
export function detectDelimiter(text: string): string {
  const firstLine = stripBom(text).split(/\r?\n/).find((l) => l.trim()) ?? "";
  let best = ",", bestN = 0;
  for (const d of [";", ",", "\t", "|"]) {
    const n = (splitCSV(firstLine, d)[0] ?? []).length;
    if (n > bestN) { best = d; bestN = n; }
  }
  return best;
}

/** Column indexes (-1 = not present) and how the amount is written. */
export interface ColumnMapping {
  date: number;
  desc: number;
  /** "signed": one amount column (optionally with a D/K direction column). "split": separate credit and debit columns. */
  mode: "signed" | "split";
  amount: number;
  credit: number;
  debit: number;
  dir: number;
  fee: number;
}

/** Header names seen in Latvian, Estonian and English bank exports (accents stripped, lower case). */
export const HEADER_HINTS = {
  date: ["datums", "date", "kuupaev", "started date", "completed date", "booking", "data"],
  desc: ["maksajuma merkis", "description", "apraksts", "details", "selgitus", "merkis", "informacija", "narrative", "payee", "beneficiary", "sanemejs", "memo", "text", "info"],
  amount: ["amount", "summa", "sum", "total"],
  credit: ["kredit", "credit", "sisse", "incoming", "paid in", "in"],
  debit: ["debet", "deebet", "debit", "valja", "outgoing", "paid out", "out"],
  dir: ["d/k", "d/c", "debit/credit", "debets/kredits", "deebet/kreedit", "dk"],
  fee: ["fee", "fees", "komisija", "komisijas maksa", "commission", "tasu", "teenustasu"],
} as const;

/** Exact header match first, then substring match for hints of 3+ characters. */
export function guessColumn(headers: readonly string[], keys: readonly string[], exclude: number[] = []): number {
  const H = headers.map(normalize);
  for (const k of keys) {
    const i = H.findIndex((h, idx) => !exclude.includes(idx) && h === k);
    if (i >= 0) return i;
  }
  for (const k of keys) {
    if (k.length < 3) continue;
    const i = H.findIndex((h, idx) => !exclude.includes(idx) && h.includes(k));
    if (i >= 0) return i;
  }
  return -1;
}

export function guessMapping(headers: readonly string[]): ColumnMapping {
  const G = HEADER_HINTS;
  const dir = guessColumn(headers, G.dir);
  const date = guessColumn(headers, G.date);
  const desc = guessColumn(headers, G.desc, [date]);
  const amount = guessColumn(headers, G.amount, [date, desc, dir]);
  const credit = guessColumn(headers, G.credit, [date, desc, amount, dir]);
  const debit = guessColumn(headers, G.debit, [date, desc, amount, dir]);
  const mode = amount < 0 && credit >= 0 && debit >= 0 ? "split" : "signed";
  const fee = guessColumn(headers, G.fee, [date, desc, amount, credit, debit, dir]);
  return { date, desc, mode, amount, credit, debit, dir, fee };
}

/** Signed amount of one row; NaN when it can't be read. */
export function rowAmount(r: readonly string[], mp: ColumnMapping): number {
  if (mp.mode === "split") {
    const c = parseNumber(r[mp.credit]), d = parseNumber(r[mp.debit]);
    if (isNaN(c) && isNaN(d)) return NaN;
    return round2((isNaN(c) ? 0 : Math.abs(c)) - (isNaN(d) ? 0 : Math.abs(d)));
  }
  let a = parseNumber(r[mp.amount]);
  if (isNaN(a)) return NaN;
  if (mp.dir >= 0) {
    const f = String(r[mp.dir] ?? "").trim().toUpperCase();
    if (f.startsWith("D")) a = -Math.abs(a);
    else if (f.startsWith("K") || f.startsWith("C")) a = Math.abs(a);
  }
  return round2(a);
}

export interface ParsedCSV {
  delimiter: string;
  headers: string[];
  rows: string[][];
  mapping: ColumnMapping;
}

/** Reads a bank export and guesses its column mapping. Throws if there is no data row. */
export function parseCSV(text: string): ParsedCSV {
  const clean = stripBom(text);
  const delimiter = detectDelimiter(clean);
  const all = splitCSV(clean, delimiter);
  if (all.length < 2) throw new Error("Need a header row and at least one data row.");
  const headers = all[0]!;
  return { delimiter, headers, rows: all.slice(1), mapping: guessMapping(headers) };
}
