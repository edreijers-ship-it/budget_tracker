import { useState } from "react";
import { ACCOUNT_TYPES, type Account, type AccountType, balance } from "@budget/core";
import { loadDemo } from "../demo";
import { type Backup, deleteAccount, exportBackup, restoreBackup, saveAccount, todayISO, wipeAll } from "../store";
import { SyncCard } from "./SyncCard";
import { Empty, TYPE_ICON, TYPE_NAME, money, readAmount, useData, useToast } from "../ui";

export function Accounts() {
  const d = useData();
  const toast = useToast();
  const [type, setType] = useState<AccountType>("bank");
  const [confirm, setConfirm] = useState<string | null>(null);

  const add = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form), name = String(f.get("name")).trim();
    let start = readAmount(String(f.get("start") ?? "")); if (isNaN(start)) start = 0;
    // Loans and card debt are stored as negative balances; let people type what they owe.
    if ((type === "loan" || type === "credit") && start > 0) start = -start;
    const extra: Partial<Account> = type === "loan" ? {
      monthlyPrincipal: readAmount(String(f.get("principal"))) || 0, monthlyInterest: readAmount(String(f.get("interest"))) || 0,
      ...(f.get("endDate") ? { endDate: String(f.get("endDate")) } : {}),
    } : {};
    await saveAccount({ name, type, startingBalance: start, order: d.accounts.length + 1, ...extra });
    form.reset();
    toast(`${name} added`);
  };

  const download = async () => {
    const b = await exportBackup();
    const url = URL.createObjectURL(new Blob([JSON.stringify(b, null, 1)], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: `budget-backup-${todayISO()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const restore = async (file: File | undefined) => {
    if (!file) return;
    try { await restoreBackup(JSON.parse(await file.text()) as Backup); toast("Backup restored"); }
    catch (e) { toast((e as Error).message || "Couldn't read that file"); }
  };
  const danger = async (what: string) => {
    if (confirm !== what) { setConfirm(what); return; }
    setConfirm(null);
    if (what === "demo") { await loadDemo(); toast("Demo data loaded"); }
    else if (what === "wipe") { await wipeAll(); toast("All data removed from this device"); }
    else { await deleteAccount(what); toast("Account deleted"); }
  };

  return (
    <>
      <div className="card">
        <h3>Accounts</h3>
        {d.accounts.length ? d.accounts.map((a) => (
          <div className="row sp item" key={a.id}>
            <span>{TYPE_ICON[a.type]} <input className="inline" defaultValue={a.name} aria-label="Account name" onBlur={(e) => e.target.value.trim() && e.target.value !== a.name && saveAccount({ ...a, name: e.target.value.trim() })} />
              <span className="mut small">{TYPE_NAME[a.type]} · starting balance {money(a.startingBalance)}</span></span>
            <span className="row"><b>{money(balance(a, d.transactions))}</b>
              <button className={`link ${confirm === a.id ? "exp" : ""}`} onClick={() => danger(a.id)}>{confirm === a.id ? "Tap again to delete it and its transactions" : "Delete"}</button></span>
          </div>
        )) : <Empty>No accounts yet.</Empty>}
      </div>
      <form className="card form" onSubmit={add}>
        <h3 className="wide">Add an account</h3>
        <label>Type<select value={type} onChange={(e) => setType(e.target.value as AccountType)}>{ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{TYPE_ICON[t]} {TYPE_NAME[t]}</option>)}</select></label>
        <label>Name<input name="name" required placeholder="e.g. Swedbank" /></label>
        <label>{type === "loan" ? "Amount owed €" : type === "credit" ? "Card balance owed €" : type === "investment" ? "Value now €" : "Balance before the first transaction €"}<input name="start" inputMode="decimal" /></label>
        {type === "loan" && <>
          <label>Principal / month €<input name="principal" inputMode="decimal" /></label>
          <label>Interest / month €<input name="interest" inputMode="decimal" /></label>
          <label>End of term<input name="endDate" type="month" /></label>
        </>}
        <button className="btn pri wide">Add account</button>
      </form>
      <SyncCard />
      <div className="card">
        <h3>Your data</h3>
        <p className="mut small">Everything is kept on this device and works without a connection. A backup file is a good idea now and then. Restoring a backup, loading the demo or deleting all data stops syncing on this device, so the sheet is never overwritten by accident.</p>
        <div className="row">
          <button className="btn" onClick={download}>Download backup</button>
          <label className="btn">Restore backup<input type="file" accept="application/json,.json" hidden onChange={(e) => restore(e.target.files?.[0])} /></label>
          <button className={`btn ${confirm === "demo" ? "danger" : ""}`} onClick={() => danger("demo")}>{confirm === "demo" ? "Tap again: this replaces your data" : "Load demo data"}</button>
          <button className={`btn ${confirm === "wipe" ? "danger" : ""}`} onClick={() => danger("wipe")}>{confirm === "wipe" ? "Tap again to delete everything" : "Delete all data"}</button>
        </div>
      </div>
    </>
  );
}
