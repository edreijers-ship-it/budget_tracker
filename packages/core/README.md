# @budget/core

The logic of the budget tracker with no UI, storage or platform code, so the browser app (PWA), later store apps and any storage adapter (Google Sheets, OneDrive, NAS) share one tested implementation. Ported from the v1 Claude app (`apps/claude-artifact/index.html`).

| Module | What it does |
|---|---|
| `model` | Record types. Every record has `id`, `ownerId`, `updatedAt` and a `deleted` marker (sync and future household sharing). |
| `csv` | Quote-aware CSV split, delimiter detection, column guessing for LV/EE/EN bank exports (signed, D/K, or split debit/credit; fee column). |
| `import` | Turns mapped rows into transactions: skips non-transaction lines, ignores repeats, books fees separately, flags unclear rows for review. |
| `review` | Auto-categorisation rules and the reasons a transaction goes to the review queue. |
| `transfers` | Suggests transfers between own accounts; confirm and unmark. |
| `ledger` | Balances, net worth, monthly income/expenses, spending by category, budget status. |
| `accounts` | Loan summary (payment, rate, term, shortfall), lender balance and investment value updates, investment gain, card spending vs fees. |
| `plan` | Monthly plan: what's due, what's done, projected month end, and the transactions "Mark paid" creates (loan principal as a transfer, interest as an expense). |
| `sync` | Last-writer-wins merge by `updatedAt`, `changedSince`, `upsert`. |

Functions are pure: they take data and return new records. Time, ids and the owner come in through a `Context` (`defaultContext(ownerId)` in the app, a fixed one in tests).

```
npm install
npm test          # vitest
npm run typecheck
npm run build     # dist/ with type declarations
```
