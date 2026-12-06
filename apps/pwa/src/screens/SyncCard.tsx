import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { spreadsheetIdFrom } from "../google";
import { wipeAll } from "../store";
import { type SyncConfig, type SyncStatus, connectSheet, disconnectSheet, syncConfig, useSyncStatus } from "../sync";
import { builtInClientId, clientId, setClientId, sheetsApi, signIn, signOut, syncEngine } from "../syncSetup";
import { useData, useToast } from "../ui";

const SETUP_GUIDE = "https://github.com/edreijers-ship-it/budget_tracker/blob/main/docs/google-sync-setup.md";

export function statusText(s: SyncStatus): string {
  const when = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never");
  switch (s.state) {
    case "off": return "Not syncing";
    case "syncing": return "Syncing…";
    case "ok": return `Synced ${when(s.lastSyncAt)}`;
    case "offline": return `Offline · last synced ${when(s.lastSyncAt)}. Changes are kept and sent when you're back online.`;
    case "signin": return "Sign in to Google to sync";
    case "error": return `Sync problem: ${s.message}`;
  }
}

export function SyncCard() {
  const d = useData();
  const toast = useToast();
  const status = useSyncStatus();
  const cfg = useLiveQuery(syncConfig, [], undefined as SyncConfig | null | undefined);
  const [cid, setCid] = useState(clientId());
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<{ id: string; title: string } | null>(null);
  const hasLocal = d.accounts.length + d.transactions.length > 0;

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try { await f(); } catch (e) { toast((e as Error).message || "Something went wrong"); } finally { setBusy(false); }
  };
  const begin = (mode: "existing" | "new") => run(async () => {
    if (!clientId()) throw new Error("Add the Google client ID first.");
    await signIn();
    let id: string, title: string;
    if (mode === "new") { id = await sheetsApi().create("Budget Tracker Data"); title = "Budget Tracker Data"; }
    else {
      const parsed = spreadsheetIdFrom(link);
      if (!parsed) throw new Error("Paste the spreadsheet's link from your browser's address bar.");
      id = parsed; title = await sheetsApi().title(id);
    }
    if (hasLocal && mode === "existing") setAsk({ id, title });
    else await finish(id, title, false);
  });
  const finish = async (id: string, title: string, replace: boolean) => {
    if (replace) await wipeAll();
    await connectSheet(id, title);
    setAsk(null);
    await syncEngine()?.start();
    toast(`Syncing with ${title}`);
  };

  if (cfg === undefined) return null;
  return (
    <div className="card">
      <h3>Sync with Google Sheets</h3>
      {cfg ? (
        <>
          <p className="small">This device syncs with <a href={`https://docs.google.com/spreadsheets/d/${cfg.spreadsheetId}`} target="_blank" rel="noreferrer">{cfg.title}</a>. The Claude app can use the same sheet.</p>
          <p className={`small ${status.state === "error" ? "warn" : "mut"}`} role="status">{statusText(status)}</p>
          <div className="row">
            {status.state === "signin" ? <button className="btn pri" disabled={busy} onClick={() => run(async () => { await signIn(); await syncEngine()?.now(); })}>Sign in to Google</button>
              : <button className="btn" disabled={busy || status.state === "syncing"} onClick={() => run(async () => { await syncEngine()?.now(); })}>Sync now</button>}
            <button className="btn" disabled={busy} onClick={() => run(async () => { syncEngine()?.stop(); await disconnectSheet(); signOut(); toast("Stopped syncing. Your data stays on this device and in the sheet."); })}>Stop syncing</button>
          </div>
        </>
      ) : ask ? (
        <>
          <p>This device already has data, and so may <b>{ask.title}</b>. What should happen?</p>
          <div className="row">
            <button className="btn pri" disabled={busy} onClick={() => run(() => finish(ask.id, ask.title, true))}>Use the sheet's data (replace this device)</button>
            <button className="btn" disabled={busy} onClick={() => run(() => finish(ask.id, ask.title, false))}>Combine both</button>
            <button className="link" onClick={() => setAsk(null)}>Cancel</button>
          </div>
          <p className="mut small">Replacing is right if this device only has demo or test data. Combining keeps everything from both.</p>
        </>
      ) : (
        <>
          <p className="mut small">Keep your data in a Google Sheet in your own Google Drive, so your phone and computer share it. Nothing passes through any server of ours.</p>
          {!builtInClientId && (
            <label>Google client ID (<a href={SETUP_GUIDE} target="_blank" rel="noreferrer">how to get one</a>)
              <input value={cid} placeholder="1234-abc.apps.googleusercontent.com" onChange={(e) => setCid(e.target.value)} onBlur={() => setClientId(cid)} />
            </label>
          )}
          <div className="form">
            <label className="wide">Existing sheet, e.g. the Claude app's "Budget Tracker Data"
              <input value={link} placeholder="https://docs.google.com/spreadsheets/d/…" onChange={(e) => setLink(e.target.value)} />
            </label>
            <button className="btn pri" disabled={busy || !link.trim()} onClick={() => begin("existing")}>Connect this sheet</button>
            <button className="btn" disabled={busy} onClick={() => begin("new")}>Create a new sheet</button>
          </div>
        </>
      )}
    </div>
  );
}
