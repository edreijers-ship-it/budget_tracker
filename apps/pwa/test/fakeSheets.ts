import { type Row, type SheetTabs, TAB_NAMES, applyWriteToTabs } from "@budget/core";

/** An in-memory Google Sheets API, enough for SheetsApi. */
export class FakeSheets {
  books = new Map<string, { title: string; tabs: Partial<SheetTabs> }>();
  calls: string[] = [];
  /** Makes matching calls fail with a 503, like a Google outage. */
  failOn: ((call: string) => boolean) | null = null;

  add(id: string, title: string, tabs: Partial<SheetTabs> = {}) { this.books.set(id, { title, tabs }); }
  tabs(id: string): SheetTabs {
    const b = this.books.get(id)!;
    return Object.fromEntries(TAB_NAMES.map((t) => [t, b.tabs[t] ?? []])) as SheetTabs;
  }

  fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input)), method = init.method ?? "GET", body = init.body ? JSON.parse(String(init.body)) : null;
    this.calls.push(`${method} ${decodeURIComponent(url.pathname.replace("/v4/spreadsheets", ""))}`);
    const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json" } });
    if (this.failOn?.(this.calls.at(-1)!)) return json({ error: { message: "Backend error" } }, 503);
    if (method === "POST" && url.pathname === "/v4/spreadsheets") {
      const id = `sheet${this.books.size + 1}_xxxxxxxxxxxxxxxxxxxx`;
      this.add(id, body.properties.title, Object.fromEntries(body.sheets.map((s: { properties: { title: string } }) => [s.properties.title, []])));
      return json({ spreadsheetId: id });
    }
    const m = url.pathname.match(/^\/v4\/spreadsheets\/([^/:]+)(.*)$/)!;
    const book = this.books.get(m[1]!);
    if (!book) return json({ error: { message: "not found" } }, 404);
    const rest = decodeURIComponent(m[2]!);
    const apply = (w: Parameters<typeof applyWriteToTabs>[1]) => { book.tabs = applyWriteToTabs(this.tabs(m[1]!), w); };
    if (method === "GET" && rest === "") {
      return url.searchParams.get("fields") === "properties.title" ? json({ properties: { title: book.title } })
        : json({ sheets: Object.keys(book.tabs).map((title) => ({ properties: { title } })) });
    }
    if (rest === ":batchUpdate") { for (const r of body.requests) book.tabs[r.addSheet.properties.title as keyof SheetTabs] = []; return json({}); }
    if (rest === "/values:batchGet") {
      return json({ valueRanges: url.searchParams.getAll("ranges").map((r) => ({ range: r, values: (book.tabs[r.split("!")[0] as keyof SheetTabs] ?? []).filter((row, i, all) => row.length || all.slice(i).some((x) => x.length)) })) });
    }
    if (rest === "/values:batchUpdate") { apply({ updates: body.data, appendTransactions: [], clears: [] }); return json({}); }
    if (rest === "/values:batchClear") { apply({ updates: [], appendTransactions: [], clears: body.ranges }); return json({}); }
    if (rest === "/values/Transactions!A1:append") { apply({ updates: [], appendTransactions: body.values as Row[], clears: [] }); return json({}); }
    return json({ error: { message: `unhandled ${method} ${rest}` } }, 400);
  };
}
