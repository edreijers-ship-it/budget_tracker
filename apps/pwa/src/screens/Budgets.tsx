import { useState } from "react";
import { addMonths, spendByCategory } from "@budget/core";
import { addCategory, currentMonth, removeCategory, setBudget } from "../store";
import { monthName, money, readAmount, useData, useToast } from "../ui";

export function Budgets() {
  const d = useData();
  const toast = useToast();
  const [mk, setMk] = useState(currentMonth());
  const [newCat, setNewCat] = useState("");
  const spend = spendByCategory(d.transactions, mk);
  const limit = new Map(d.budgets.map((b) => [b.category, b.amount]));
  const cats = d.categories.filter((c) => c !== "Income");
  const totalB = cats.reduce((s, c) => s + (limit.get(c) ?? 0), 0), totalS = cats.reduce((s, c) => s + (spend[c] ?? 0), 0);

  return (
    <>
      <div className="row month-nav"><button className="btn" onClick={() => setMk(addMonths(mk, -1))}>‹</button><h2>{monthName(mk)}</h2><button className="btn" onClick={() => setMk(addMonths(mk, 1))}>›</button></div>
      <div className="card">
        <div className="row sp"><b>All categories</b><span>{money(totalS)} of {money(totalB)}</span></div>
        {cats.map((c) => {
          const b = limit.get(c) ?? 0, s = spend[c] ?? 0, pct = b ? (s / b) * 100 : s ? 100 : 0;
          return (
            <div className="catline" key={c}>
              <div className="row sp small">
                <span>{c}{c !== "Other" && <button className="link" title={`Remove ${c}`} onClick={() => removeCategory(c).then(() => toast(`${c} removed; its transactions are now Other`))}>✕</button>}</span>
                <span className={s > b && (b || s) ? "exp" : ""}>{money(s)} of
                  <input className="mini" inputMode="decimal" defaultValue={b || ""} placeholder="no limit" aria-label={`${c} monthly limit`}
                    onBlur={(e) => { const v = readAmount(e.target.value); if ((isNaN(v) ? 0 : v) !== b) setBudget(c, isNaN(v) ? 0 : v); }} /></span>
              </div>
              <div className="track"><div className={pct > 100 ? "exp-bg" : pct > 85 ? "warn-bg" : "inc-bg"} style={{ width: `${Math.min(100, pct)}%` }} /></div>
            </div>
          );
        })}
      </div>
      <form className="card row" onSubmit={(e) => { e.preventDefault(); addCategory(newCat).then(() => setNewCat("")); }}>
        <input placeholder="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} /><button className="btn">Add category</button>
      </form>
    </>
  );
}
