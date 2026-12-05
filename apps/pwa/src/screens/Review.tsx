import { useState } from "react";
import { type Transaction, reviewQueue } from "@budget/core";
import { updateTransaction } from "../store";
import { CategorySelect, Empty, accountLabel, money, useData, useToast } from "../ui";
import { TxEditor } from "./TxEditor";

/** Every unclear transaction, from any account. Fix the category inline, open for a full edit, or mark it fine. */
export function Review() {
  const { transactions, accounts, categories } = useData();
  const toast = useToast();
  const [edit, setEdit] = useState<Transaction | null>(null);
  const queue = reviewQueue(transactions);
  const byId = new Map(accounts.map((a) => [a.id, a]));
  if (!queue.length) return <Empty>Nothing to review. Imports and unclear transactions land here when something needs a look.</Empty>;

  return (
    <>
      <p className="mut">{queue.length} transaction{queue.length > 1 ? "s" : ""} need a look. Money moved between your own accounts is easiest to settle under Transfers.</p>
      {queue.map((t) => (
        <div className="card item" key={t.id}>
          <div className="row sp"><b>{t.description}</b><b className={t.amount > 0 ? "inc" : "exp"}>{money(t.amount)}</b></div>
          <div className="mut small">{t.date} · {accountLabel(byId.get(t.accountId))}</div>
          <div className="warn small">{t.review}</div>
          <div className="row">
            <CategorySelect value={t.category} categories={categories} onChange={(category) => updateTransaction(t.id, { category, review: "" }).then(() => toast(`${category} · reviewed`))} />
            <button className="btn" onClick={() => setEdit(t)}>Edit</button>
            <button className="btn pri" onClick={() => updateTransaction(t.id, { review: "" }).then(() => toast("Marked as fine"))}>Looks fine</button>
          </div>
        </div>
      ))}
      {edit && <TxEditor tx={edit} onClose={() => setEdit(null)} />}
    </>
  );
}
