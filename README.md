# budget_tracker

Personal budget tracker for EUR accounts: bank, savings, cash, credit card, investment and loan accounts, bank CSV import with fee tracking, automatic transfer detection between your own accounts, a review queue for unclear transactions, monthly budgets, a monthly plan of expected income and expenses, and a dashboard.

## What's here

| Path | What it is |
|---|---|
| `apps/claude-artifact/index.html` | Version 1, running as a Claude app. Data lives in a Google Sheet ("Budget Tracker Data") through the Google Sheets connector, so phone and PC share it. Opened as a plain file it falls back to browser storage. |
| `apps/offline/budget-tracker.html` | The first single-file version that keeps data only in the browser. |
| `docs/brief-and-requirements.md` | The original brief. |
| `docs/standalone-app-plan.md` | Plan for version 2: a standalone phone + PC app with Google Drive, OneDrive or NAS storage. |
| `apps/pwa/` | Version 2 standalone app: installable, offline-first browser app (React + Vite + IndexedDB) for phone and PC. See its README. |
| `packages/core/` | Version 2 core library (TypeScript): CSV import, transfer detection, review rules, loans, plan and sync merge, with unit tests (`npm test`). |
| `tests/` | Headless browser test of the Sheets sync, import, review, plan, investments and loans, using a mock of the Sheets connector. |

## Google Sheet layout

Tabs: `Transactions` (id, date, description, amount, category, accountId, isTransfer, transferPairId, createdAt, deleted, isValuation, plannedId, reviewReason), `Accounts` (id, name, type, startingBalance, order, deleted, monthlyPrincipal, monthlyInterest, endDate), `Budgets`, `Settings`, `Planned`.

## Running the tests

```
cd tests
npm install playwright-core
CHROME_PATH=/path/to/chrome node sheets-sync.test.js
```

## Version 2 (standalone app)

```
npm install
npm run dev        # the app at http://localhost:5173
npm test           # core library and app store tests
```
