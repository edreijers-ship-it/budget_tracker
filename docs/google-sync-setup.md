# Setting up hosting and Google Sheets sync

The standalone app (`apps/pwa`) is a static site. It needs two one-time setups: a host with an https address, so it can be installed on a phone, and a Google sign-in key ("OAuth client ID"), so it can read and write your sheet. Your financial data never goes to GitHub or to any server of ours. It moves only between your devices and your own Google Sheet.

## 1. Publish the app on GitHub Pages

The workflow `.github/workflows/pages.yml` builds the app and publishes it each time `main` changes.

1. On a free GitHub account, GitHub Pages only works for **public** repositories. Either make this repository public (Settings → General → Danger Zone → Change visibility), or upgrade to GitHub Pro. The published site is public either way. It holds only the app's code, never your data.
2. Settings → Pages → Build and deployment → Source: **GitHub Actions**.
3. Merge the app into `main`, or run the workflow by hand: Actions → pages → Run workflow.
4. The app is then at `https://edreijers-ship-it.github.io/budget_tracker/`.

To install it: on Android, open the address in Chrome and choose **Install app**. On iPhone, open it in Safari and choose **Share → Add to Home Screen**. On a PC, use the install icon in Chrome's or Edge's address bar.

## 2. Create the Google sign-in key

You do this once, in the Google Cloud Console, signed in with the Google account that owns the sheet.

1. Create a project, for example "Budget Tracker".
2. APIs & Services → Library → **Google Sheets API** → Enable.
3. Google Auth Platform → **Branding**: app name "Budget Tracker", your email as support and developer contact. Save.
4. Google Auth Platform → **Audience**: user type **External**, publishing status **Testing**. Under Test users, add your own Google account (and anyone else in the household who will use it).
5. Google Auth Platform → **Data Access** → Add or remove scopes → add `https://www.googleapis.com/auth/spreadsheets`. Save.
6. Google Auth Platform → **Clients** → Create client → Application type **Web application**. Under **Authorized JavaScript origins** add:
   - `https://edreijers-ship-it.github.io`
   - `http://localhost:5173` and `http://localhost` (for running it on your computer)

   Leave redirect URIs empty. Create, then copy the **Client ID** (it ends in `.apps.googleusercontent.com`). The client secret isn't needed.

While the app is in Testing, Google shows an "unverified app" warning at sign-in. That is expected for an app only you use: choose Continue. Verification is needed only before selling the app to other people.

## 3. Give the client ID to the app

The client ID for this project is already built in (`apps/pwa/src/config.ts`). For a different Google Cloud project, either:

- **For the hosted app:** GitHub → Settings → Secrets and variables → Actions → **Variables** → New repository variable named `GOOGLE_CLIENT_ID` with the client ID. Then re-run the pages workflow. (A client ID isn't a secret; it only works from the origins listed above.)
- **Or on one device:** in the app, open Accounts & data → Sync with Google Sheets and paste it into "Google client ID".

## 4. Connect the sheet

In the app: Accounts & data → Sync with Google Sheets. Paste the link of the Claude app's sheet ("Budget Tracker Data") and choose **Connect this sheet**, or choose **Create a new sheet**.

If the device already has data (for example the demo), you're asked whether to use the sheet's data or combine both. Do this on each device. They then stay in step through the sheet, and the Claude app keeps working on the same sheet.

## How sync behaves

- It syncs when the app opens, a few seconds after each change, every minute while open, and when the connection comes back. Offline changes are kept on the device until then.
- The sheet keeps exactly the Claude app's layout, so both apps can be used side by side.
- If the same transaction is changed differently on two sides between syncs, this device's version is kept. If one side deleted it and the other edited it, the edit is kept.
- Loading the demo, restoring a backup or deleting all data on a device stops sync on that device, so the sheet can't be emptied by accident. Connect again afterwards.
