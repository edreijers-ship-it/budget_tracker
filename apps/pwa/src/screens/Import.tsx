import { useState } from "react";
import { type ColumnMapping, type ParsedCSV, detectTransfers, importRows, parseCSV, parseDate, rowAmount } from "@budget/core";
import { context, putTransactions, todayISO } from "../store";
import { AccountSelect, Empty, money, useData, useToast } from "../ui";

export function Import() {
  const d = useData();
  const toast = useToast();
  const [csv, setCsv] = useState<ParsedCSV | null>(null);
  const [error, setError] = useState("");
  const [accountId, setAccountId] = useState(d.accounts[0]?.id ?? "");

  if (!d.accounts.length) return <Empty>Add the account you're importing into under Accounts &amp; data first.</Empty>;

  const load = (text: string) => {
    try { setCsv(parseCSV(text)); setError(""); } catch (e) { setCsv(null); setError((e as Error).message); }
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const buf = await f.arrayBuffer();
    // Most banks export UTF-8; some older exports are Windows-1257 (Baltic). Fall back when UTF-8 has broken characters.
    let text = new TextDecoder("utf-8").decode(buf);
    if (text.includes("�")) text = new TextDecoder("windows-1257").decode(buf);
    load(text);
  };
  const setMap = (k: keyof ColumnMapping, v: string | number) => csv && setCsv({ ...csv, mapping: { ...csv.mapping, [k]: v } });

  const run = async () => {
    const account = d.accounts.find((a) => a.id === accountId);
    if (!csv || !account) return toast("Choose the account first");
    const r = importRows({ rows: csv.rows, mapping: csv.mapping, account, existing: d.transactions, categories: d.categories, today: todayISO() },
      await context());
    await putTransactions(r.transactions);
    const sugg = detectTransfers([...d.transactions, ...r.transactions], { windowDays: d.settings.transferWindowDays, rejectedPairs: d.rejectedPairs }).length;
    toast([`Imported ${r.imported}`, r.fees && `${r.fees} fees`, `skipped ${r.skipped}`, r.duplicates && `${r.duplicates} already there`,
      r.flagged && `${r.flagged} to review`, sugg && `${sugg} transfer suggestions`].filter(Boolean).join(" · "));
    setCsv(null);
    if (r.flagged) location.hash = "review";
  };

  const col = (k: keyof ColumnMapping, label: string, optional = true) => csv && (
    <label>{label}
      <select value={csv.mapping[k] as number} onChange={(e) => setMap(k, +e.target.value)}>
        {optional && <option value={-1}>— none —</option>}
        {csv.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
      </select>
    </label>
  );

  return (
    <>
      <div className="card">
        <h3>Bank or card statement (CSV)</h3>
        <p className="mut small">Export transactions from your internet bank as CSV. Columns are guessed for Swedbank, SEB, Luminor, Citadele, Revolut and most others; check them below. Importing the same file twice is safe: rows already here are skipped.</p>
        <div className="row">
          <input type="file" accept=".csv,text/csv,text/plain" onChange={(e) => onFile(e.target.files?.[0])} aria-label="CSV file" />
          <label className="small">into <AccountSelect value={accountId} onChange={setAccountId} accounts={d.accounts} /></label>
        </div>
        <details><summary className="small mut">…or paste the text</summary>
          <textarea rows={5} placeholder="Paste CSV here" onChange={(e) => e.target.value.trim() && load(e.target.value)} aria-label="CSV text" />
        </details>
        {error && <p className="warn">{error}</p>}
      </div>
      {csv && (
        <div className="card">
          <h3>Columns</h3>
          <div className="form">
            {col("date", "Date", false)}
            {col("desc", "Description")}
            <label>Amount is
              <select value={csv.mapping.mode} onChange={(e) => setMap("mode", e.target.value)}>
                <option value="signed">one column (minus = out)</option><option value="split">separate in / out columns</option>
              </select>
            </label>
            {csv.mapping.mode === "signed" ? <>{col("amount", "Amount", false)}{col("dir", "Debit/credit marker (D/K)")}</> : <>{col("credit", "Money in")}{col("debit", "Money out")}</>}
            {col("fee", "Fee")}
          </div>
          <h3>Preview</h3>
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>Description</th><th className="num">Amount</th></tr></thead>
            <tbody>{csv.rows.slice(0, 6).map((r, i) => {
              const date = parseDate(r[csv.mapping.date]), amt = rowAmount(r, csv.mapping);
              return <tr key={i}><td className={date ? "" : "warn"}>{date ?? r[csv.mapping.date] ?? "?"}</td><td>{r[csv.mapping.desc] ?? ""}</td>
                <td className={`num ${isNaN(amt) ? "warn" : amt > 0 ? "inc" : "exp"}`}>{isNaN(amt) ? "?" : money(amt)}</td></tr>;
            })}</tbody>
          </table></div>
          <p className="mut small">{csv.rows.length} rows. Lines that aren't transactions (totals, opening balance) are skipped. Anything unclear goes to Review.</p>
          <button className="btn pri" onClick={run}>Import {csv.rows.length} rows</button>
        </div>
      )}
    </>
  );
}
