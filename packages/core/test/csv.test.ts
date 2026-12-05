import { describe, expect, it } from "vitest";
import { detectDelimiter, guessMapping, parseCSV, rowAmount, splitCSV } from "../src";

describe("splitCSV", () => {
  it("handles quotes, doubled quotes, delimiters and newlines inside quotes", () => {
    const rows = splitCSV('a;b;c\r\n"x;y";"say ""hi""";"line1\nline2"\n\n', ";");
    expect(rows).toEqual([["a", "b", "c"], ["x;y", 'say "hi"', "line1\nline2"]]);
  });
});

describe("detectDelimiter", () => {
  it("prefers the delimiter giving most header columns, ignoring a BOM", () => {
    expect(detectDelimiter("﻿Datums;Summa;Apraksts\n1;2;3")).toBe(";");
    expect(detectDelimiter("Date,Amount,Description\n")).toBe(",");
    expect(detectDelimiter("Date\tAmount\tDescription")).toBe("\t");
  });
});

describe("guessMapping", () => {
  it("Swedbank LV style: amount plus D/K column", () => {
    const mp = guessMapping(["Klienta konts", "Ieraksta tips", "Datums", "Saņēmējs/Maksātājs", "Informācija saņēmējam", "Summa", "Valūta", "Debets/Kredīts"]);
    expect(mp).toMatchObject({ date: 2, mode: "signed", amount: 5, dir: 7 });
    expect(rowAmount(["", "", "", "", "", "12,50", "EUR", "D"], mp)).toBe(-12.5);
    expect(rowAmount(["", "", "", "", "", "12,50", "EUR", "K"], mp)).toBe(12.5);
  });

  it("split debit/credit columns", () => {
    const mp = guessMapping(["Date", "Description", "Debit", "Credit"]);
    expect(mp).toMatchObject({ date: 0, desc: 1, mode: "split", debit: 2, credit: 3, fee: -1 });
    expect(rowAmount(["", "", "20.00", ""], mp)).toBe(-20);
    expect(rowAmount(["", "", "", "100"], mp)).toBe(100);
    expect(rowAmount(["", "", "", ""], mp)).toBeNaN();
  });

  it("Revolut style: signed amount and a Fee column", () => {
    const mp = guessMapping(["Type", "Product", "Started Date", "Completed Date", "Description", "Amount", "Fee", "Currency", "State", "Balance"]);
    expect(mp).toMatchObject({ date: 2, desc: 4, mode: "signed", amount: 5, fee: 6, dir: -1 });
  });
});

describe("parseCSV", () => {
  it("throws when there is no data row", () => {
    expect(() => parseCSV("Date,Amount\n")).toThrow(/at least one data row/);
  });
  it("returns headers, rows and mapping", () => {
    const p = parseCSV("Datums;Apraksts;Summa\n01.12.2026;Rimi;-4,20\n");
    expect(p.delimiter).toBe(";");
    expect(p.rows).toEqual([["01.12.2026", "Rimi", "-4,20"]]);
    expect(p.mapping).toMatchObject({ date: 0, desc: 1, amount: 2 });
  });
});
