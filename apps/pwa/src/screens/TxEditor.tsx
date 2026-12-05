import { useState } from "react";
import type { Transaction } from "@budget/core";
import { deleteTransaction, unmarkTransfer, updateTransaction } from "../store";
import { AccountSelect, CategorySelect, Modal, readAmount, useData, useToast } from "../ui";

/** Full edit of any transaction: every field, mark reviewed, unmark transfer, delete. */
export function TxEditor({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const { accounts, categories } = useData();
  const toast = useToast();
  const [f, setF] = useState({
    date: tx.date, description: tx.description, amount: String(tx.amount).replace(".", ","),
    category: tx.category, accountId: tx.accountId,
  });
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = readAmount(f.amount);
    if (isNaN(amount) || !f.date) return toast("Check the date and amount");
    await updateTransaction(tx.id, { ...f, amount, review: "" });
    toast(tx.review ? "Saved and marked as reviewed" : "Saved");
    onClose();
  };

  return (
    <Modal title="Edit transaction" onClose={onClose}>
      {tx.review && <p className="warn small">Needs a look: {tx.review}</p>}
      <form className="form" onSubmit={save}>
        <label>Date<input type="date" value={f.date} onChange={(e) => set("date")(e.target.value)} /></label>
        <label>Amount (negative = money out)<input inputMode="decimal" value={f.amount} onChange={(e) => set("amount")(e.target.value)} /></label>
        <label className="wide">Description<input value={f.description} onChange={(e) => set("description")(e.target.value)} /></label>
        <label>Category<CategorySelect value={f.category} onChange={set("category")} categories={categories} /></label>
        <label>Account<AccountSelect value={f.accountId} onChange={set("accountId")} accounts={accounts} /></label>
        {tx.isTransfer && <p className="small mut wide">This is a confirmed transfer, so it never counts as income or spending. <button type="button" className="link" onClick={async () => { await unmarkTransfer(tx.id); toast("Transfer unmarked"); onClose(); }}>Unmark transfer</button></p>}
        {tx.isValuation && <p className="small mut wide">This is a value or balance update. It changes the balance but isn't income or spending.</p>}
        <div className="row sp wide">
          <button type="button" className="btn danger" onClick={async () => { await deleteTransaction(tx.id); toast("Deleted"); onClose(); }}>Delete</button>
          <button className="btn pri">{tx.review ? "Save and mark reviewed" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}
