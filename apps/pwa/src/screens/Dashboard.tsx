import { balance, budgetStatus, lastMonths, monthEnd, monthTotals, netWorth, reviewQueue, spendByCategory } from "@budget/core";
import { currentMonth } from "../store";
import { Empty, Stat, TYPE_ICON, monthName, money, useData } from "../ui";

const PALETTE = ["#10b981", "#6366f1", "#f59e0b", "#06b6d4", "#ec4899", "#a855f7", "#f97316", "#64748b", "#14b8a6", "#e11d48", "#84cc16", "#0ea5e9"];

export function Dashboard() {
  const d = useData();
  if (!d.accounts.length) return <Empty>No accounts yet. Add one under Accounts &amp; data, or load the demo data there to look around.</Empty>;
  const mk = currentMonth(), months = lastMonths(mk, 6);
  const { income, expenses } = monthTotals(d.transactions, mk);
  const spend = Object.entries(spendByCategory(d.transactions, mk)).sort((a, b) => b[1] - a[1]);
  const totalSpend = spend.reduce((s, [, v]) => s + v, 0);
  const series = months.map((m) => ({ m, ...monthTotals(d.transactions, m), nw: netWorth(d.accounts, d.transactions, monthEnd(m)) }));
  const max = Math.max(1, ...series.flatMap((s) => [s.income, s.expenses]));
  const over = budgetStatus(d.budgets, d.transactions, d.categories, mk).filter((b) => b.over && b.limit);
  const toReview = reviewQueue(d.transactions).length;

  return (
    <>
      <div className="grid g4">
        <Stat label="Net worth" value={money(netWorth(d.accounts, d.transactions))} />
        <Stat label={`Income · ${monthName(mk, false)}`} value={money(income)} tone="inc" />
        <Stat label={`Spending · ${monthName(mk, false)}`} value={money(expenses)} tone="exp" />
        <Stat label="Left this month" value={money(income - expenses)} tone={income - expenses >= 0 ? "inc" : "exp"} sub={toReview ? `${toReview} to review` : undefined} />
      </div>
      {over.length > 0 && <div className="card warn">Over budget: {over.map((b) => `${b.category} (${money(b.spent)} of ${money(b.limit)})`).join(", ")}</div>}
      <div className="grid g2">
        <div className="card">
          <h3>Income and spending, last 6 months</h3>
          <div className="bars" role="img" aria-label="Income and spending by month">
            {series.map((s) => (
              <div className="bar-col" key={s.m} title={`${monthName(s.m)}: in ${money(s.income)}, out ${money(s.expenses)}`}>
                <div className="bar-pair">
                  <div className="bar inc-bg" style={{ height: `${(s.income / max) * 100}%` }} />
                  <div className="bar exp-bg" style={{ height: `${(s.expenses / max) * 100}%` }} />
                </div>
                <div className="mut small">{monthName(s.m, false)}</div>
              </div>
            ))}
          </div>
          <div className="legend small"><span className="dot inc-bg" /> Income <span className="dot exp-bg" /> Spending</div>
        </div>
        <div className="card">
          <h3>Where the money went · {monthName(mk)}</h3>
          {spend.length ? spend.map(([c, v], i) => (
            <div key={c} className="catline">
              <div className="row sp small"><span><span className="dot" style={{ background: PALETTE[i % PALETTE.length] }} /> {c}</span><span>{money(v)} · {Math.round((v / totalSpend) * 100)}%</span></div>
              <div className="track"><div style={{ width: `${(v / totalSpend) * 100}%`, background: PALETTE[i % PALETTE.length] }} /></div>
            </div>
          )) : <Empty>No spending this month yet.</Empty>}
        </div>
      </div>
      <div className="grid g2">
        <div className="card">
          <h3>Accounts</h3>
          {d.accounts.map((a) => {
            const b = balance(a, d.transactions);
            return <div className="row sp item" key={a.id}><span>{TYPE_ICON[a.type]} {a.name}</span><b className={b < 0 ? "exp" : ""}>{money(b)}</b></div>;
          })}
        </div>
        <div className="card">
          <h3>Net worth</h3>
          {series.map((s) => <div className="row sp item small" key={s.m}><span>{monthName(s.m)}</span><b>{money(s.nw)}</b></div>)}
        </div>
      </div>
    </>
  );
}
