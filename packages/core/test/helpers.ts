import type { Account, Context, Transaction } from "../src";

export function testContext(ownerId = "user_1"): Context {
  let n = 0;
  return { ownerId, now: () => "2026-12-05T12:00:00.000Z", newId: () => `id${++n}` };
}

export function account(over: Partial<Account> & Pick<Account, "id">): Account {
  return { ownerId: "user_1", updatedAt: "2026-01-01T00:00:00.000Z", name: over.id, type: "bank", startingBalance: 0, ...over };
}

let seq = 0;
export function tx(over: Partial<Transaction> & Pick<Transaction, "accountId" | "date" | "amount">): Transaction {
  return {
    id: over.id ?? `t${++seq}`, ownerId: "user_1", updatedAt: "2026-01-01T00:00:00.000Z",
    description: "x", category: over.amount > 0 ? "Income" : "Other", isTransfer: false, ...over,
  };
}
