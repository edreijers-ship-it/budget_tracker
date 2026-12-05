import { type ReactNode, createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Account, AccountType, BudgetData } from "@budget/core";

const fmt = new Intl.NumberFormat("lv-LV", { style: "currency", currency: "EUR" });
export const money = (n: number) => fmt.format(Math.abs(n) < 0.005 ? 0 : n);

export const TYPE_ICON: Record<AccountType, string> = { bank: "🏦", savings: "🐖", cash: "💵", credit: "💳", investment: "📈", loan: "🧾" };
export const TYPE_NAME: Record<AccountType, string> = { bank: "Bank", savings: "Savings", cash: "Cash", credit: "Credit card", investment: "Investment", loan: "Loan" };

export const accountLabel = (a: Account | undefined) => (a ? `${TYPE_ICON[a.type]} ${a.name}` : "—");

export const monthName = (mk: string, withYear = true) =>
  new Date(+mk.slice(0, 4), +mk.slice(5, 7) - 1, 1).toLocaleString("en", { month: withYear ? "long" : "short", ...(withYear ? { year: "numeric" } : {}) });

/** Reads "12,50", "12.50", "-3" etc. NaN when empty or invalid. */
export const readAmount = (s: string): number => {
  const x = s.replace(/\s/g, "").replace(",", ".");
  return x && /^[+-]?\d*\.?\d+$/.test(x) ? Number(x) : NaN;
};

/* ------------------------------ data context ------------------------------ */

export const DataContext = createContext<BudgetData | null>(null);
export function useData(): BudgetData {
  const d = useContext(DataContext);
  if (!d) throw new Error("useData outside DataContext");
  return d;
}

/* ---------------------------------- toast ---------------------------------- */

const ToastContext = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2800);
    return () => clearTimeout(t);
  }, [msg]);
  const show = useCallback((m: string) => setMsg(m), []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {msg && <div className="toast" role="status">{msg}</div>}
    </ToastContext.Provider>
  );
}

/* ---------------------------------- modal ---------------------------------- */

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal card" role="dialog" aria-label={title}>
        <div className="row sp"><h2>{title}</h2><button className="link" onClick={onClose} aria-label="Close">✕</button></div>
        {children}
      </div>
    </div>
  );
}

export function Stat({ label, value, tone, sub }: { label: string; value: string; tone?: "inc" | "exp" | undefined; sub?: ReactNode }) {
  return (
    <div className="card stat">
      <div className="lbl">{label}</div>
      <div className={`val ${tone ?? ""}`}>{value}</div>
      {sub && <div className="mut small">{sub}</div>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function CategorySelect({ value, onChange, categories, name }: { value?: string; onChange?: (v: string) => void; categories: string[]; name?: string }) {
  return (
    <select name={name} value={value} onChange={(e) => onChange?.(e.target.value)}>
      {categories.map((c) => <option key={c}>{c}</option>)}
    </select>
  );
}

export function AccountSelect({ value, onChange, accounts, name, allowEmpty }: { value?: string; onChange?: (v: string) => void; accounts: Account[]; name?: string; allowEmpty?: string }) {
  return (
    <select name={name} value={value} onChange={(e) => onChange?.(e.target.value)}>
      {allowEmpty != null && <option value="">{allowEmpty}</option>}
      {accounts.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
    </select>
  );
}
