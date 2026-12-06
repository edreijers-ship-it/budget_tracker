import { type Cell, type Row, type SheetTabs, type SheetWrite, TAB_NAMES, TABS, toSheetValue } from "@budget/core";

/**
 * Google sign-in (Google Identity Services, token flow in the browser) and the
 * Google Sheets API calls sync needs. No server of ours is involved: the token
 * stays in this page and the data goes straight between the device and Google.
 */

// Full Sheets access lets the app open the sheet the Claude app already uses. For a public
// release this should move to drive.file plus the Google Picker (see docs/standalone-app-plan.md).
export const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const API = "https://sheets.googleapis.com/v4/spreadsheets";

export type TokenProvider = (opts?: { interactive?: boolean }) => Promise<string>;
export type Fetch = typeof fetch;

interface GisTokenResponse { access_token?: string; expires_in?: number; error?: string; error_description?: string }
interface GisTokenClient { requestAccessToken(o?: { prompt?: string }): void; callback: (r: GisTokenResponse) => void }
interface GisWindow { google?: { accounts: { oauth2: { initTokenClient(c: { client_id: string; scope: string; callback: (r: GisTokenResponse) => void; error_callback?: (e: { type: string; message?: string }) => void }): GisTokenClient; revoke(token: string, done?: () => void): void } } } }

let gisLoad: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if ((window as GisWindow).google?.accounts) return Promise.resolve();
  gisLoad ??= new Promise((ok, fail) => {
    const s = Object.assign(document.createElement("script"), { src: "https://accounts.google.com/gsi/client", async: true });
    s.onload = () => ok();
    s.onerror = () => { gisLoad = null; fail(new Error("Couldn't load Google sign-in. Check your connection.")); };
    document.head.appendChild(s);
  });
  return gisLoad;
}

/** A token provider for a Google OAuth client id. Tokens last about an hour and are renewed on demand. */
export function googleTokenProvider(clientId: string): TokenProvider & { revoke(): void } {
  let token = "", expires = 0;
  let client: GisTokenClient | null = null;
  let pending: { ok: (t: string) => void; fail: (e: Error) => void } | null = null;
  const get: TokenProvider = async ({ interactive = false } = {}) => {
    if (token && Date.now() < expires - 60_000) return token;
    await loadGis();
    const oauth = (window as GisWindow).google!.accounts.oauth2;
    client ??= oauth.initTokenClient({
      client_id: clientId, scope: SCOPE,
      callback: (r) => {
        const p = pending; pending = null;
        if (r.error || !r.access_token) return p?.fail(new SignInNeeded(r.error_description || r.error || "Google sign-in was cancelled."));
        token = r.access_token; expires = Date.now() + (r.expires_in ?? 3600) * 1000; p?.ok(token);
      },
      // e.g. the popup was blocked because there was no click, or the person closed it
      error_callback: (e) => { const p = pending; pending = null; p?.fail(new SignInNeeded(e.message || "Sign in to Google to sync.")); },
    });
    return new Promise<string>((ok, fail) => {
      pending?.fail(new SignInNeeded("Superseded"));
      pending = { ok, fail };
      client!.requestAccessToken({ prompt: interactive ? "select_account" : "" });
    });
  };
  return Object.assign(get, {
    revoke() { if (token) (window as GisWindow).google?.accounts.oauth2.revoke(token); token = ""; expires = 0; },
  });
}

export class SignInNeeded extends Error {}
export class SheetError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** Thin Sheets API client. */
export class SheetsApi {
  constructor(private token: TokenProvider, private fetchFn: Fetch = (...a) => fetch(...a)) {}

  private async call<T>(url: string, init: RequestInit = {}, retry = true): Promise<T> {
    const res = await this.fetchFn(url, { ...init, headers: { Authorization: `Bearer ${await this.token()}`, "Content-Type": "application/json", ...init.headers } });
    if (res.status === 401 && retry) return this.call(url, init, false);
    if (!res.ok) {
      let msg = `Google Sheets error ${res.status}`;
      try { msg = ((await res.json()) as { error?: { message?: string } }).error?.message || msg; } catch { /* keep status text */ }
      if (res.status === 404) msg = "That spreadsheet wasn't found. Check the link, and that this Google account can open it.";
      if (res.status === 403) msg = "This Google account can't edit that spreadsheet.";
      throw new SheetError(msg, res.status);
    }
    return (await res.json()) as T;
  }

  /** Creates a spreadsheet with the five tabs and headers. Returns its id. */
  async create(title: string): Promise<string> {
    const r = await this.call<{ spreadsheetId: string }>(API, { method: "POST", body: JSON.stringify({ properties: { title }, sheets: TAB_NAMES.map((t) => ({ properties: { title: t } })) }) });
    await this.writeHeaders(r.spreadsheetId, TAB_NAMES);
    return r.spreadsheetId;
  }

  async title(id: string): Promise<string> {
    return (await this.call<{ properties: { title: string } }>(`${API}/${id}?fields=properties.title`)).properties.title;
  }

  /** Adds any missing tabs (and their headers), then reads all five. */
  async readTabs(id: string): Promise<SheetTabs> {
    const meta = await this.call<{ sheets?: { properties: { title: string } }[] }>(`${API}/${id}?fields=sheets.properties.title`);
    const have = new Set((meta.sheets ?? []).map((s) => s.properties.title));
    const missing = TAB_NAMES.filter((t) => !have.has(t));
    if (missing.length) {
      await this.call(`${API}/${id}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests: missing.map((title) => ({ addSheet: { properties: { title } } })) }) });
      await this.writeHeaders(id, missing);
    }
    const q = new URLSearchParams({ valueRenderOption: "UNFORMATTED_VALUE", dateTimeRenderOption: "FORMATTED_STRING", majorDimension: "ROWS" });
    for (const t of TAB_NAMES) q.append("ranges", `${t}!A1:${TABS[t].lastCol}`);
    const r = await this.call<{ valueRanges: { values?: Row[] }[] }>(`${API}/${id}/values:batchGet?${q}`);
    const tabs = Object.fromEntries(TAB_NAMES.map((t, i) => [t, r.valueRanges[i]?.values ?? []])) as SheetTabs;
    // A tab whose header row was wiped gets it back, so v1 and v2 keep reading it the same way.
    const headerless = TAB_NAMES.filter((t) => !tabs[t].length);
    if (headerless.length) { await this.writeHeaders(id, headerless); for (const t of headerless) tabs[t] = [[...TABS[t].header]]; }
    return tabs;
  }

  async write(id: string, w: SheetWrite): Promise<void> {
    const enc = (rows: Row[]): Cell[][] => rows.map((r) => r.map(toSheetValue));
    if (w.updates.length) await this.call(`${API}/${id}/values:batchUpdate`, { method: "POST", body: JSON.stringify({ valueInputOption: "USER_ENTERED", data: w.updates.map((u) => ({ range: u.range, values: enc(u.values) })) }) });
    if (w.clears.length) await this.call(`${API}/${id}/values:batchClear`, { method: "POST", body: JSON.stringify({ ranges: w.clears }) });
    if (w.appendTransactions.length) await this.call(`${API}/${id}/values/${encodeURIComponent("Transactions!A1")}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, { method: "POST", body: JSON.stringify({ values: enc(w.appendTransactions) }) });
  }

  private async writeHeaders(id: string, tabs: readonly (keyof typeof TABS)[]) {
    await this.call(`${API}/${id}/values:batchUpdate`, { method: "POST", body: JSON.stringify({ valueInputOption: "RAW", data: tabs.map((t) => ({ range: `${t}!A1:${TABS[t].lastCol}1`, values: [TABS[t].header] })) }) });
  }
}

/** Accepts a spreadsheet id or any Google Sheets link. */
export function spreadsheetIdFrom(input: string): string | null {
  const s = input.trim();
  const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/) ?? s.match(/^([a-zA-Z0-9_-]{20,})$/);
  return m ? m[1]! : null;
}
