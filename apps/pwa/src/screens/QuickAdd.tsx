import { useState } from "react";
import { addTransaction, todayISO } from "../store";
import { AccountSelect, Empty, money, readAmount, useData, useToast } from "../ui";

/** Phone-first: amount, a category tap, save. Cash account is chosen by default. */
export function QuickAdd() {
  const { accounts, categories, transactions } = useData();
  const toast = useToast();
  const [kind, setKind] = useState<"expense" | "income">("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Groceries");
  const defaultAcc = (accounts.find((a) => a.type === "cash") ?? accounts[0])?.id ?? "";
  const [accountId, setAccountId] = useState(defaultAcc);
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(todayISO());

  if (!accounts.length) return <Empty>Add an account first under Accounts &amp; data, or load the demo data there.</Empty>;
  const acc = accounts.some((a) => a.id === accountId) ? accountId : defaultAcc;
  const cats = kind === "income" ? ["Income"] : categories.filter((c) => c !== "Income");
  const cat = kind === "income" ? "Income" : category;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = readAmount(amount);
    if (!(n > 0)) return toast("Enter an amount");
    await addTransaction({ accountId: acc, date, description: description.trim() || cat, amount: kind === "income" ? n : -n, category: cat });
    toast(`Saved ${money(kind === "income" ? n : -n)} · ${cat}`);
    setAmount(""); setDescription(""); setDate(todayISO());
  };

  const recent = transactions.filter((t) => t.accountId === acc).slice(0, 5);
  return (
    <div className="quick">
      <form className="card" onSubmit={save}>
        <div className="seg">
          <button type="button" className={kind === "expense" ? "on exp" : ""} onClick={() => setKind("expense")}>Expense</button>
          <button type="button" className={kind === "income" ? "on inc" : ""} onClick={() => setKind("income")}>Income</button>
        </div>
        <input className="big" name="amount" inputMode="decimal" placeholder="0,00 €" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus aria-label="Amount" />
        {kind === "expense" && (
          <div className="chips" role="group" aria-label="Category">
            {cats.map((c) => <button type="button" key={c} className={`chip ${c === cat ? "on" : ""}`} onClick={() => setCategory(c)}>{c}</button>)}
          </div>
        )}
        <div className="grid g2">
          <AccountSelect value={acc} onChange={setAccountId} accounts={accounts} />
          <input type="date" value={date} onChange={(e) => setDate(e.target.value || todayISO())} aria-label="Date" />
        </div>
        <input placeholder="Note (optional)" value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Note" />
        <button className="btn pri wide">Save</button>
      </form>
      {recent.length > 0 && (
        <div className="card">
          <h3>Latest on this account</h3>
          {recent.map((t) => (
            <div className="row sp small" key={t.id}><span>{t.date.slice(8)}.{t.date.slice(5, 7)} {t.description}</span><b className={t.amount > 0 ? "inc" : "exp"}>{money(t.amount)}</b></div>
          ))}
        </div>
      )}
    </div>
  );
}
