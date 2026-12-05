import { detectTransfers } from "@budget/core";
import { confirmTransfer, rejectTransfer, setTransferWindow, unmarkTransfer } from "../store";
import { Empty, accountLabel, money, useData, useToast } from "../ui";

export function Transfers() {
  const d = useData();
  const toast = useToast();
  const byId = new Map(d.accounts.map((a) => [a.id, a]));
  const sugg = detectTransfers(d.transactions, { windowDays: d.settings.transferWindowDays, rejectedPairs: d.rejectedPairs });
  const pairs = new Map<string, typeof d.transactions>();
  for (const t of d.transactions) if (t.isTransfer && t.transferPairId) pairs.set(t.transferPairId, [...(pairs.get(t.transferPairId) ?? []), t]);
  const confirmed = [...pairs.values()].map((p) => p.slice().sort((a, b) => a.amount - b.amount)).slice(0, 50);

  return (
    <>
      <div className="card">
        <div className="row sp"><h3>Suggested transfers</h3>
          <label className="small mut">Match within <input type="number" min={0} max={30} value={d.settings.transferWindowDays} style={{ width: 60 }}
            onChange={(e) => setTransferWindow(Math.max(0, +e.target.value || 0))} /> days</label></div>
        <p className="mut small">Money out of one of your accounts and the same amount into another within a few days. Confirm it and neither side counts as income or spending.</p>
        {sugg.length ? sugg.map((s) => (
          <div className="item" key={s.out.id + s.in.id}>
            <div className="row sp small"><span>{s.out.date} · {accountLabel(byId.get(s.out.accountId))} · {s.out.description}</span><b className="exp">{money(s.out.amount)}</b></div>
            <div className="row sp small"><span>{s.in.date} · {accountLabel(byId.get(s.in.accountId))} · {s.in.description}</span><b className="inc">{money(s.in.amount)}</b></div>
            <div className="row">
              <button className="btn pri" onClick={() => confirmTransfer(s.out, s.in).then(() => toast("Transfer confirmed"))}>Confirm transfer</button>
              <button className="btn" onClick={() => rejectTransfer(s.out, s.in).then(() => toast("Won't suggest this pair again"))}>Not a transfer</button>
            </div>
          </div>
        )) : <Empty>No suggestions right now.</Empty>}
      </div>
      <div className="card">
        <h3>Confirmed transfers</h3>
        {confirmed.length ? confirmed.map((p) => (
          <div className="row sp item small" key={p[0]!.transferPairId!}>
            <span>{p[0]!.date} · {p.map((t) => accountLabel(byId.get(t.accountId))).join(" → ")}</span>
            <span className="row"><b>{money(Math.abs(p[0]!.amount))}</b><button className="link" onClick={() => unmarkTransfer(p[0]!.id).then(() => toast("Unmarked"))}>Unmark</button></span>
          </div>
        )) : <Empty>None yet.</Empty>}
      </div>
    </>
  );
}
