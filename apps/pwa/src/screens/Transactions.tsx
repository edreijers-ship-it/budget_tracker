import { useState } from "react";
import type { Transaction } from "@budget/core";
import { AccountSelect, Empty, accountLabel, money, useData } from "../ui";
import { TxEditor } from "./TxEditor";

export function Transactions() {
  const { transactions, accounts, categories } = useData();
  const [q, setQ] = useState(""), [account, setAccount] = useState(""), [category, setCategory] = useState(""), [kind, setKind] = useState("");
  const [edit, setEdit] = useState<Transaction | null>(null);
  const [limit, setLimit] = useState(200);
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const needle = q.trim().toLowerCase();
  const list = transactions.filter((t) =>
    (!account || t.accountId === account) && (!category || t.category === category) &&
    (!kind || (kind === "in" ? t.amount > 0 : kind === "out" ? t.amount < 0 : kind === "transfer" ? t.isTransfer : !!t.review)) &&
    (!needle || t.description.toLowerCase().includes(needle)));

  return (
    <>
      <div className="card filters">
        <input type="search" placeholder="Search descriptions" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
        <AccountSelect value={account} onChange={setAccount} accounts={accounts} allowEmpty="All accounts" />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
          <option value="">All categories</option>{categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind">
          <option value="">Everything</option><option value="out">Money out</option><option value="in">Money in</option><option value="transfer">Transfers</option><option value="review">To review</option>
        </select>
      </div>
      <div className="card">
        {list.length === 0 ? <Empty>No transactions match.</Empty> : (
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>Description</th><th className="hide-phone">Account</th><th>Category</th><th className="num">Amount</th></tr></thead>
            <tbody>
              {list.slice(0, limit).map((t) => (
                <tr key={t.id} onClick={() => setEdit(t)} className="click">
                  <td className="nowrap">{t.date.slice(8)}.{t.date.slice(5, 7)}.{t.date.slice(2, 4)}</td>
                  <td>{t.description}{t.review && <span className="tag warn-tag" title={t.review}>review</span>}</td>
                  <td className="hide-phone mut">{accountLabel(byId.get(t.accountId))}</td>
                  <td>{t.isValuation ? <span className="tag">Value update</span> : t.isTransfer ? <span className="tag tr">Transfer</span> : <span className="tag">{t.category}</span>}</td>
                  <td className={`num ${t.amount > 0 ? "inc" : "exp"}`}>{money(t.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {list.length > limit && <button className="btn wide" onClick={() => setLimit(limit + 200)}>Show more ({list.length - limit} left)</button>}
      </div>
      {edit && <TxEditor tx={edit} onClose={() => setEdit(null)} />}
    </>
  );
}
