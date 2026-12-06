# Standalone app plan

Version 1 runs inside the Claude app and keeps its data in a Google Sheet. This plan describes version 2: a standalone app for phone and PC that could be sold, and that can later keep its data on a home NAS.

## Goals

- One app for phone (quick cash entry) and PC (analysis, imports, review).
- Works offline. Changes sync when a connection returns.
- The user chooses where the data lives: Google Drive, OneDrive, or their own NAS. No data is stored on servers we run.
- Same features as v1: accounts (bank, savings, cash, credit card, investment, loan), CSV import with fees, transfer detection, review queue, budgets, monthly plan, dashboard.

## Recommended stack

| Part | Choice | Why |
|---|---|---|
| UI | React + TypeScript + Vite | Typed data model, large ecosystem, easy to test |
| Phone and PC | Progressive Web App first; Capacitor later for App Store / Play Store | One codebase. Users can install the PWA from the browser, with no store review needed |
| Local data | IndexedDB (via Dexie) | Offline-first cache on every device |
| Charts | Recharts | Named in the brief |
| Tests | Vitest for logic, Playwright for the UI | The v1 parser and transfer-detection tests carry over |

## Data and sync model

Every record (transaction, account, budget, plan item) gets `id`, `updatedAt` and a `deleted` marker in place of a hard delete. Each device keeps a full local copy. Sync swaps changed records since the last sync, and the newer `updatedAt` wins for each record. This works the same whatever the storage backend is.

The storage backend sits behind one interface:

```ts
interface StorageAdapter {
  connect(): Promise<void>;                 // sign in / reach the server
  pull(since: string | null): Promise<Change[]>;
  push(changes: Change[]): Promise<void>;
}
```

## Storage adapters, in build order

1. **Google Sheets / Drive** (first, so v1 and v2 share the same data). Google sign-in in the browser using the `drive.file` scope. That scope only reaches files the app created or the user picked, and Google treats it as non-sensitive, so it avoids the costly security review that full Drive or Sheets access needs for a public app. The app keeps using the existing Budget Tracker Data sheet layout (tabs Transactions, Accounts, Budgets, Settings, Planned), with an `updatedAt` column added.
2. **OneDrive**. Microsoft sign-in (MSAL.js) and Microsoft Graph, storing a JSON change log in the app's own folder (`Files.ReadWrite.AppFolder`).
3. **NAS (self-hosted)**. A small server in a Docker container (Node + SQLite, or PocketBase) on Synology/QNAP, with the same pull/push endpoints. Reach it from outside the home through Tailscale or a reverse proxy with HTTPS. This step is the home-hosted option, with no cloud provider involved.

## Making it sellable

- Accounts and payments: a licence key or a subscription for the app itself. The user's financial data never passes through our servers, which keeps GDPR duties small. We still need a privacy policy and terms.
- Google and Microsoft app registrations, with a verified domain and a privacy policy page.
- A library of bank CSV formats (Swedbank, SEB, Luminor, Citadele, Revolut, card statements) with saved column mappings per bank.
- Later: automatic bank feeds through a PSD2 account-information provider. This needs research into current providers, prices and licensing, and is out of scope until the core app is stable.

## Milestones

1. Port v1 logic (CSV parser, transfer detection, review rules, loan maths) into a typed core library with unit tests. **Done:** `packages/core`.
2. React UI with the local IndexedDB store; installable PWA with the phone Quick add screen. **Done:** `apps/pwa`.
3. Google Sheets adapter with sync; v1 and v2 can be used side by side on the same sheet. **Done:** three-way merge against the last synced copy, so the sheet keeps v1's exact layout (no extra columns). Uses the full `spreadsheets` scope for now, so it can open the sheet v1 already made; switch to `drive.file` + Google Picker before a public release. Setup: `docs/google-sync-setup.md`.
4. OneDrive adapter.
5. NAS server in Docker and its adapter.
6. Packaging (Capacitor for stores), licensing, website and privacy policy.

## Decisions (Emils, 2026-12-05)

- **Distribution:** start as an installable browser app (PWA). Store apps (Capacitor) stay on the roadmap as a likely way to monetise later, so the code keeps native packaging in mind from the start.
- **NAS:** Emils is building one now. The NAS adapter stays at milestone 5; the hardware and Docker support get confirmed when it is ready.
- **Household:** not needed now. Design for it later: one main account owns the budget and decides what each household member can see (per account, per category, totals only, or nothing). Every record therefore carries an owner field from day one, and sync is written so read-only sharing of chosen data can be added without a migration.
