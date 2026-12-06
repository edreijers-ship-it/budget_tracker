# Budget Tracker app (PWA)

The standalone app (milestone 2 of `docs/standalone-app-plan.md`): an installable browser app for phone and PC, built on `@budget/core`.

- **Offline first.** Data lives in the browser's IndexedDB on each device, and the app itself is cached by a service worker, so it opens and works without a connection.
- **Phone:** opens on Quick add (amount, tap a category, save; cash wallet by default), with a bottom bar for Dashboard, Review and Transactions.
- **PC:** dashboard, transactions with full edit, CSV import with column mapping and preview, review queue, transfer suggestions, budgets, monthly plan, investments, loans and cards, accounts, backup and restore.
- **Sync with Google Sheets** (same sheet and layout as the Claude app): see `docs/google-sync-setup.md` for the one-time Google and GitHub Pages setup.
- Every record carries `ownerId`, `updatedAt` and a `deleted` marker, ready for household sharing later.

```
npm install            # at the repository root
npm run dev            # http://localhost:5173
npm test -w apps/pwa   # store tests (fake IndexedDB)
npm run build -w apps/pwa && CHROME_PATH=/path/to/chrome npm run e2e -w apps/pwa
```

`npm run build` writes a static site to `dist/` that can be served from any HTTPS host (installing as an app needs HTTPS, or localhost).

To install: open the site in Chrome or Edge and choose **Install app**, or on iPhone use Safari's **Share → Add to Home Screen**.
