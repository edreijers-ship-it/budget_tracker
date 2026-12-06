import { useLiveQuery } from "dexie-react-hooks";
import { type ReactNode, useEffect, useState } from "react";
import { detectTransfers, reviewQueue } from "@budget/core";
import { loadData } from "./store";
import { useSyncStatus } from "./sync";
import { syncEngine } from "./syncSetup";
import { statusText } from "./screens/SyncCard";
import { DataContext, ToastProvider } from "./ui";
import { Accounts } from "./screens/Accounts";
import { Budgets } from "./screens/Budgets";
import { Dashboard } from "./screens/Dashboard";
import { Import } from "./screens/Import";
import { Invest } from "./screens/Invest";
import { Plan } from "./screens/Plan";
import { QuickAdd } from "./screens/QuickAdd";
import { Review } from "./screens/Review";
import { Transactions } from "./screens/Transactions";
import { Transfers } from "./screens/Transfers";

type Tab = { id: string; label: string; icon: string; view: () => ReactNode; phone?: boolean };
const TABS: Tab[] = [
  { id: "quick", label: "Quick add", icon: "➕", view: () => <QuickAdd />, phone: true },
  { id: "dashboard", label: "Dashboard", icon: "📊", view: () => <Dashboard />, phone: true },
  { id: "review", label: "Review", icon: "🔎", view: () => <Review />, phone: true },
  { id: "plan", label: "Monthly plan", icon: "🗓️", view: () => <Plan /> },
  { id: "transactions", label: "Transactions", icon: "📋", view: () => <Transactions />, phone: true },
  { id: "import", label: "Import CSV", icon: "📥", view: () => <Import /> },
  { id: "transfers", label: "Transfers", icon: "🔁", view: () => <Transfers /> },
  { id: "budgets", label: "Budgets", icon: "🎯", view: () => <Budgets /> },
  { id: "invest", label: "Investments & loans", icon: "📈", view: () => <Invest /> },
  { id: "accounts", label: "Accounts & data", icon: "⚙️", view: () => <Accounts /> },
];

const chip = (s: string) => ({ syncing: "⟳ Syncing", ok: "✓ Synced", offline: "Offline", signin: "Sign in to sync", error: "⚠ Sync problem" } as Record<string, string>)[s] ?? "";

const initialTab = () => {
  const h = location.hash.slice(1);
  return TABS.some((t) => t.id === h) ? h : matchMedia("(max-width: 700px)").matches ? "quick" : "dashboard";
};

export function App() {
  const data = useLiveQuery(loadData, []);
  const [tab, setTab] = useState(initialTab);
  const [more, setMore] = useState(false);
  const sync = useSyncStatus();
  useEffect(() => { void syncEngine()?.start(); return () => syncEngine()?.stop(); }, []);
  useEffect(() => {
    const on = () => setTab(initialTab());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const go = (id: string) => { location.hash = id; setTab(id); setMore(false); scrollTo(0, 0); };

  if (!data) return <div className="loading">Loading…</div>;
  const reviewCount = reviewQueue(data.transactions).length;
  const transferCount = detectTransfers(data.transactions, { windowDays: data.settings.transferWindowDays, rejectedPairs: data.rejectedPairs }).length;
  const badge = (id: string) => (id === "review" ? reviewCount : id === "transfers" ? transferCount : 0);
  const current = TABS.find((t) => t.id === tab) ?? TABS[1]!;

  return (
    <DataContext.Provider value={data}>
      <ToastProvider>
        <header className="top">
          <div className="row sp"><div className="brand">💶 Budget Tracker</div>
            {sync.state !== "off" && <button className={`syncchip ${sync.state}`} onClick={() => go("accounts")} title={statusText(sync)}>{chip(sync.state)}</button>}</div>
          <nav className="tabs" aria-label="Sections">
            {TABS.map((t) => (
              <button key={t.id} className={t.id === tab ? "on" : ""} onClick={() => go(t.id)}>
                {t.label}{badge(t.id) > 0 && <span className="badge">{badge(t.id)}</span>}
              </button>
            ))}
          </nav>
        </header>
        <main className="page" data-tab={tab}>
          <div className="row sp phone-title"><h1>{current.label}</h1>
            {sync.state !== "off" && <button className={`syncchip ${sync.state}`} onClick={() => go("accounts")} title={statusText(sync)}>{chip(sync.state)}</button>}</div>
          {current.view()}
        </main>
        <nav className="bottom" aria-label="Phone sections">
          {TABS.filter((t) => t.phone).map((t) => (
            <button key={t.id} className={t.id === tab ? "on" : ""} onClick={() => go(t.id)}>
              <span>{t.icon}</span>{t.label.split(" ")[0]}{badge(t.id) > 0 && <span className="badge">{badge(t.id)}</span>}
            </button>
          ))}
          <button className={more ? "on" : ""} onClick={() => setMore(!more)}><span>☰</span>More</button>
        </nav>
        {more && (
          <div className="more card">
            {TABS.filter((t) => !t.phone).map((t) => (
              <button key={t.id} onClick={() => go(t.id)}>{t.icon} {t.label}{badge(t.id) > 0 && <span className="badge">{badge(t.id)}</span>}</button>
            ))}
          </div>
        )}
      </ToastProvider>
    </DataContext.Provider>
  );
}
