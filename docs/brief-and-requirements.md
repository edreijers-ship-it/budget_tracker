# Budget Tracker — Project Brief & Requirements

A single-page, local-first personal finance app for tracking income, expenses, budgets and net worth across multiple bank accounts and a cash wallet, with automatic detection of transfers between the user's own accounts so that internal money movement is never counted as income or expense.

## 1. Context & Goals

- Currency: **EUR only** (Latvian user; format numbers as `€1.234,56`-style locale output).
- Data sources: manual entry, bank CSV exports (Swedbank, SEB, Luminor, Revolut style), and a manual cash wallet account (cash transactions are the "missing link" and must be first-class citizens).
- All data stays **local** (localStorage or local file); no accounts or bank credentials are required — no Open Banking API integration needed for v1.
- The user must be able to confirm or reject every automatic classification (especially transfers).

## 2. Core Modules

### 2.1 Accounts
- Account types: `bank`, `savings`, `cash`.
- Each account has: id, name, type, starting balance.
- Balance = starting balance + sum of signed transaction amounts for that account.
- Net worth = sum of all account balances.

### 2.2 Transactions
- Fields: id, date (ISO), description, **signed amount** (positive = income, negative = expense), category, account, `isTransfer` flag.
- Manual add/edit (inline description edit)/delete, with account and category filters.
- Categories (extendable): Income; expenses: Housing, Groceries, Eating out, Transport, Utilities, Health, Shopping, Entertainment, Other. Manual income entries auto-categorize as "Income".

### 2.3 CSV Import (flexible bank-agnostic parser)
- Input: uploaded file or pasted text; first row is headers.
- **Delimiter auto-detection** (`;`, `,`, tab, `|` — pick the one producing the most columns). Support quoted cells.
- **Number parsing**: handle both `1234.56` and `1.234,56` / `-12,50` (European formats), strip `€` and spaces. Rule: if the last comma appears after the last dot, treat comma as decimal separator and strip dots; otherwise strip commas.
- **Date parsing**: both `YYYY-MM-DD` and `DD.MM.YYYY` (and `/` `.` `-` separators), normalized to ISO.
- **Column mapping UI**: after parsing, show detected headers and let the user map: date column, description column, signed amount column, OR separate credit/debit columns (amount = credit − debit). Auto-guess mappings from header names (e.g. match `date/datums`, `description/details/maksājuma mērķis/selgitus`, `amount/sum`, `credit/kredīt/sisse`, `debit/deebet/välja`).
- Target account selector: imported rows go into one chosen account.
- Skip rows with unparseable dates or zero amounts; report "imported N, skipped M".

### 2.4 Transfer Detection (the key differentiator)
Problem: money moved between the user's own accounts appears as an expense in one bank and income in the other. These must be excluded from income/expense statistics while still affecting balances.

Algorithm:
1. Candidates: all transactions not already marked as transfers — outflows (amount < 0) and inflows (amount > 0), sorted by date.
2. A match = one outflow + one inflow where:
   - different accounts,
   - amounts equal within tolerance ±€0.02,
   - dates within a configurable window (default 4 days).
3. Each transaction participates in at most one match per pass.
4. Matches are shown as **suggestions** (with both descriptions, dates, accounts). The user must **Confirm** or **Reject** each one (or Confirm all). Confirmed pairs get `isTransfer = true` and are excluded from all income/expense/savings stats, budgets, and category breakdowns; they still count toward account balances and net worth.
5. Rejections are remembered so the same pair isn't re-suggested.
6. Confirmed transfers are listed in a dedicated view with an "unmark" action.

### 2.5 Budgets
- Monthly budget (EUR) per expense category, editable.
- Progress bar per category: current-month spend (transfers excluded) vs budget, red/over-budget state.

### 2.6 Dashboard
- Stat cards: this month's income, expenses, net saved, savings rate (%) = (income − expenses) / income, all excluding transfers.
- Charts (6-month window, current month included):
  - Bar chart: income vs expenses per month.
  - Donut/pie: current-month spending by category (category colors consistent everywhere).
  - Line: net worth trend (cumulative all-account balance at month ends).
  - Account balance list with type icons (bank 🏦, savings 🐖, cash 💵).

## 3. Data Model (reference)

```jsonc
{
  "accounts": [{ "id": "…", "name": "Swedbank", "type": "bank|savings|cash" }],
  "transactions": [{
    "id": "…", "accountId": "…", "date": "2026-11-15",
    "description": "Rimi groceries", "amount": -186.40,
    "category": "food", "isTransfer": false
  }],
  "budgets": { "food": 450, "housing": 700 },   // monthly, per expense category
  "startingBalances": { "<accountId>": 1200 }
}
```

Persist the whole state to localStorage (single JSON key, versioned) on every change.

## 4. Non-Functional Requirements

- Single-page app, mobile-friendly, dark theme (slate background, indigo accents, emerald = income, red = expense).
- No backend, no auth, no external network calls in v1.
- Currency formatting via Intl (`en-LV`, EUR).
- Charts library: Recharts or equivalent.
- Include a "load demo data" seed (3 accounts incl. cash, ~40 transactions over 6 months, some pre-made transfer pairs, two recent unmatched pairs left as suggestions) so the app is immediately explorable.

## 5. Acceptance Criteria

1. Import a Swedbank-style CSV (`;` delimiter, `1.234,56` amounts, `DD.MM.YYYY` dates) → all rows appear in the chosen account with correct sign and normalized dates.
2. Import a Revolut-style CSV (`,` delimiter, single signed amount column, `YYYY-MM-DD`) → works with different mapping.
3. "Salary" received in Bank A and a same-amount outgoing "Transfer to savings" from Bank B within 4 days produce exactly one suggestion; confirming it removes €X from both this month's income and expenses while net worth is unchanged.
4. Confirmed transfers do not appear in category breakdowns or count against budgets.
5. Deleting a confirmed transfer's "unmark" re-includes it in stats and may re-suggest the pair.
6. Cash wallet transactions appear in stats exactly like bank transactions.
7. Savings rate, budget bars and all charts update instantly after any add/import/confirm.
8. Data survives page reload.

## 6. Out of Scope (v1)

- Bank API / Open Banking / PSD2 aggregation.
- Multi-currency and conversion.
- Recurring transaction rules, investment tracking.
- Multi-user or sync.