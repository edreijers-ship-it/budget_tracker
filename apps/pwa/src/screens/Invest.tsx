import { addMonths, cardMonth, investmentSummary, lastMonths, loanSummary } from "@budget/core";
import { currentMonth, saveAccount, setInvestmentValue, setLoanBalance } from "../store";
import { Empty, Stat, monthName, money, readAmount, useData, useToast } from "../ui";

export function Invest() {
  const d = useData();
  const toast = useToast();
  const mk = currentMonth();
  const inv = d.accounts.filter((a) => a.type === "investment"), loans = d.accounts.filter((a) => a.type === "loan"), cards = d.accounts.filter((a) => a.type === "credit");
  const invS = inv.map((a) => ({ a, s: investmentSummary(a, d.transactions) }));
  const loanS = loans.map((a) => ({ a, s: loanSummary(a, d.transactions, mk) }));
  const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

  return (
    <>
      <div className="grid g4">
        <Stat label="Investments value" value={money(sum(invS.map((x) => x.s.value)))} />
        <Stat label="Gain / loss" value={money(sum(invS.map((x) => x.s.gain)))} tone={sum(invS.map((x) => x.s.gain)) >= 0 ? "inc" : "exp"} />
        <Stat label="Loans owed" value={money(sum(loanS.map((x) => x.s.owed)))} tone="exp" />
        <Stat label="Loan payments / month" value={money(sum(loanS.map((x) => x.s.monthlyPayment)))} />
      </div>
      <div className="grid g2">
        <div className="card">
          <h3>📈 Investments</h3>
          {invS.length ? invS.map(({ a, s }) => (
            <div className="item" key={a.id}>
              <div className="row sp"><b>{a.name}</b><b>{money(s.value)}</b></div>
              <div className="mut small">Put in {money(s.contributed)} · <span className={s.gain >= 0 ? "inc" : "exp"}>{s.gain >= 0 ? "+" : ""}{money(s.gain)}{s.gainPct != null && ` (${s.gainPct}%)`}</span></div>
              <form className="row" onSubmit={(e) => { e.preventDefault(); const v = readAmount(new FormData(e.currentTarget).get("v") as string);
                if (isNaN(v)) return toast("Enter the current value"); setInvestmentValue(a, d.transactions, v).then(() => toast(`${a.name}: value set to ${money(v)}`)); e.currentTarget.reset(); }}>
                <input name="v" inputMode="decimal" placeholder="Current value €" aria-label={`${a.name} current value`} /><button className="btn">Update value</button>
              </form>
            </div>
          )) : <Empty>No investment accounts yet. Add one under Accounts &amp; data.</Empty>}
          <p className="mut small">Money you move into an investment is a transfer, not spending. Value updates change the balance and net worth but never count as income.</p>
        </div>
        <div className="card">
          <h3>🧾 Loans</h3>
          {loanS.length ? loanS.map(({ a, s }) => (
            <div className="item" key={a.id}>
              <div className="row sp"><b>{a.name}</b><b className="exp">{money(s.owed)} owed</b></div>
              <div className="form small">
                <label>Principal / month €<input inputMode="decimal" defaultValue={a.monthlyPrincipal ?? ""} onBlur={(e) => saveAccount({ ...a, monthlyPrincipal: readAmount(e.target.value) || 0 })} /></label>
                <label>Interest / month €<input inputMode="decimal" defaultValue={a.monthlyInterest ?? ""} onBlur={(e) => saveAccount({ ...a, monthlyInterest: readAmount(e.target.value) || 0 })} /></label>
                <label>Remaining balance €<input inputMode="decimal" key={s.owed} defaultValue={s.owed > 0 ? s.owed : ""} onBlur={(e) => { const v = readAmount(e.target.value); if (!isNaN(v) && v !== s.owed) setLoanBalance(a, d.transactions, v).then(() => toast(`${a.name}: balance set to ${money(v)}`)); }} /></label>
                <label>End of term<input type="month" defaultValue={a.endDate ?? ""} onBlur={(e) => saveAccount({ ...a, endDate: e.target.value || undefined })} /></label>
              </div>
              <div className="mut small">{s.paidOff ? "Paid off 🎉" : <>
                Payment {money(s.monthlyPayment)} / month
                {s.approxAnnualRatePct != null && ` · about ${s.approxAnnualRatePct}% a year`}
                {s.paymentsLeft != null && ` · ends ${monthName(a.endDate!)}, ${s.paymentsLeft} payments left`}
                {s.owedAtEnd != null && Math.abs(s.owedAtEnd) > 1 && (s.owedAtEnd > 0
                  ? <span className="exp"> · {money(s.owedAtEnd)} would still be owed at the end at this principal rate (a balloon payment or rate change?)</span>
                  : s.monthsAtCurrentPace != null && <span className="inc"> · at this rate it's paid off in {monthName(addMonths(mk, s.monthsAtCurrentPace))}, early</span>)}
              </>}</div>
            </div>
          )) : <Empty>No loans yet. Add one under Accounts &amp; data.</Empty>}
          <p className="mut small">Paying a loan from your bank is a transfer into the loan account. Use the Monthly plan, or confirm it under Transfers.</p>
        </div>
      </div>
      <div className="card">
        <h3>💳 Credit cards</h3>
        {cards.length ? cards.map((a) => {
          const m = cardMonth(a, d.transactions, mk), fees12 = sum(lastMonths(mk, 12).map((x) => cardMonth(a, d.transactions, x).fees));
          return <div className="item" key={a.id}><b>{a.name}</b><div className="mut small">This month {money(m.spent)} spent · <span className={m.fees ? "exp" : ""}>{money(m.fees)} fees</span> · fees in the last 12 months {money(fees12)}</div></div>;
        }) : <Empty>No credit cards yet.</Empty>}
        <p className="mut small">Import the card statement into the card account. Fees come from a fee column or from descriptions like "fee" or "komisija".</p>
      </div>
    </>
  );
}
