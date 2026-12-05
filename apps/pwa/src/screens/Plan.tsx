import { useState } from "react";
import { addMonths, planSummary } from "@budget/core";
import { addPlanned, currentMonth, deletePlanned, markPlannedDone, todayISO } from "../store";
import { AccountSelect, CategorySelect, Stat, TYPE_ICON, monthName, money, readAmount, useData, useToast } from "../ui";

export function Plan() {
  const d = useData();
  const toast = useToast();
  const [mk, setMk] = useState(currentMonth());
  const ps = planSummary(d.planned, d.transactions, mk), today = todayISO();
  const byId = new Map(d.accounts.map((a) => [a.id, a]));
  const targets = d.accounts.filter((a) => a.type === "loan" || a.type === "investment");
  const [kind, setKind] = useState<"expense" | "income">("expense");

  const add = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form), amount = readAmount(String(f.get("amount")));
    if (!(amount > 0)) return toast("Enter an amount");
    const repeat = f.get("repeat") === "once" ? "once" : "monthly";
    await addPlanned({ kind, name: String(f.get("name")).trim(), amount, category: kind === "income" ? "Income" : String(f.get("category")),
      accountId: String(f.get("accountId") ?? ""), toAccountId: String(f.get("toAccountId") ?? ""), day: Math.min(31, Math.max(1, +String(f.get("day")) || 1)),
      repeat, ...(repeat === "once" ? { month: mk } : {}) });
    form.reset();
    toast("Added to plan");
  };

  return (
    <>
      <div className="row month-nav"><button className="btn" onClick={() => setMk(addMonths(mk, -1))}>‹</button><h2>{monthName(mk)}</h2><button className="btn" onClick={() => setMk(addMonths(mk, 1))}>›</button></div>
      <div className="grid g4">
        <Stat label="Planned income" value={money(ps.plannedIncome)} tone="inc" sub={`${money(ps.remainingIncome)} still to come`} />
        <Stat label="Planned expenses" value={money(ps.plannedExpenses)} tone="exp" sub={`${money(ps.remainingExpenses)} still to pay`} />
        <Stat label="Actual so far" value={money(ps.income - ps.expenses)} tone={ps.income >= ps.expenses ? "inc" : "exp"} sub={`${money(ps.income)} in · ${money(ps.expenses)} out`} />
        <Stat label="Expected month end" value={money(ps.projectedNet)} tone={ps.projectedNet >= 0 ? "inc" : "exp"} sub="actual + what's still planned" />
      </div>
      <div className="card">
        {ps.items.length ? ps.items.map((x) => (
          <div className="row sp item" key={x.id}>
            <span><span className="mut">{x.due.slice(8)}.{x.due.slice(5, 7)}</span> <b>{x.name}</b> <span className="tag">{x.category}</span>
              <span className="mut small"> {x.repeat === "monthly" ? "every month" : "once"}{byId.get(x.toAccountId ?? "") ? ` → ${TYPE_ICON[byId.get(x.toAccountId!)!.type]} ${byId.get(x.toAccountId!)!.name}` : ""}</span></span>
            <span className="row">
              <b className={x.kind === "income" ? "inc" : "exp"}>{money(x.kind === "income" ? x.amount : -x.amount)}</b>
              {x.isDone ? <span className="tag ok">{x.kind === "income" ? "Received" : "Paid"} {money(x.done)}</span> : <>
                {x.due < today && <span className="tag bad">Overdue</span>}
                <button className="btn" onClick={async () => toast((await markPlannedDone(x, d.accounts)) ? `${x.name} booked` : "Add an account first")}>{x.kind === "income" ? "Mark received" : "Mark paid"}</button></>}
              <button className="link" title="Remove from plan" onClick={() => deletePlanned(x.id)}>✕</button>
            </span>
          </div>
        )) : <p className="mut">Nothing planned for this month yet. Add salary, rent, loan payments, investments and other regular items below.</p>}
      </div>
      <form className="card form" onSubmit={add}>
        <h3 className="wide">Add to plan</h3>
        <div className="seg wide">
          <button type="button" className={kind === "expense" ? "on exp" : ""} onClick={() => setKind("expense")}>Expense</button>
          <button type="button" className={kind === "income" ? "on inc" : ""} onClick={() => setKind("income")}>Income</button>
        </div>
        <label className="wide">Name<input name="name" required placeholder="e.g. Car loan payment" /></label>
        <label>Amount €<input name="amount" inputMode="decimal" required /></label>
        {kind === "expense" && <label>Category<CategorySelect name="category" categories={d.categories.filter((c) => c !== "Income")} /></label>}
        <label>From account<AccountSelect name="accountId" accounts={d.accounts} allowEmpty="Any account" /></label>
        <label>Day of month<input name="day" type="number" min={1} max={31} defaultValue={1} /></label>
        <label>Repeats<select name="repeat"><option value="monthly">Every month</option><option value="once">This month only</option></select></label>
        {kind === "expense" && targets.length > 0 && <label className="wide">Goes into<select name="toAccountId"><option value="">Not a loan or investment</option>
          {targets.map((a) => <option key={a.id} value={a.id}>{TYPE_ICON[a.type]} {a.name}</option>)}</select></label>}
        <button className="btn pri wide">Add</button>
        <p className="mut small wide">Mark paid creates the real transaction, so it shows in your stats and budgets. For a loan, the principal moves to the loan account as a transfer and the interest is booked as an expense.</p>
      </form>
    </>
  );
}
