// Browser smoke test of the built app: phone quick add, demo data, CSV import, review, transfers, and working offline.
// Run after `npm run build`:  node e2e/smoke.mjs   (set CHROME_PATH to a Chrome or Chromium binary)
import { chromium, devices } from "playwright-core";
import { preview } from "vite";

const port = 4173, url = `http://localhost:${port}/`;
const server = await preview({ root: new URL("..", import.meta.url).pathname, preview: { port, strictPort: true } });

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const errors = [];
let failed = false;
const check = (cond, msg) => { console.log(`${cond ? "✓" : "✗"} ${msg}`); if (!cond) failed = true; };
try {
  const ctx = await browser.newContext({ ...devices["Pixel 7"] });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.goto(url);
  await page.getByText("Add an account first").waitFor();
  check(true, "phone opens on Quick add");

  // Add a cash account
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: /Accounts & data/ }).click();
  await page.locator("select").first().selectOption("cash");
  await page.locator("input[name=name]").fill("Wallet");
  await page.locator("input[name=start]").fill("50");
  await page.getByRole("button", { name: "Add account" }).click();
  await page.getByText("Wallet added").waitFor();

  // Quick add an expense
  await page.getByRole("button", { name: /Quick/ }).click();
  await page.getByLabel("Amount").fill("4,20");
  await page.getByRole("button", { name: "Eating out" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByText(/Saved .*4,20.*Eating out/).waitFor();
  check(true, "quick add saves an expense");
  await page.getByRole("button", { name: /Dashboard/ }).click();
  check(await page.getByText("45,80").first().isVisible(), "dashboard shows the new balance 45,80 €");

  // Import a CSV with a fee, a refund and a transfer
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: /Import CSV/ }).click();
  await page.locator("details summary").click();
  await page.getByLabel("CSV text").fill("Datums;Apraksts;Summa;Komisija\n01.12.2026;RIMI;-10,00;0\n02.12.2026;ATM;-20,00;1,50\n03.12.2026;Mystery;5,00;\n");
  await page.getByRole("button", { name: /Import 3 rows/ }).click();
  await page.getByText(/Imported 3 · 1 fees/).waitFor();
  check(page.url().endsWith("#review"), "import with unclear rows opens Review");
  check(await page.getByText("Money in: income, a refund or a transfer?").isVisible(), "unclear money-in row is in the review queue");
  check(await page.getByText("No category matched").isVisible(), "uncategorised ATM row is in the review queue");
  await page.getByRole("button", { name: "Looks fine" }).first().click();
  await page.getByRole("button", { name: "Looks fine" }).nth(1).waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Looks fine" }).click();
  await page.getByText("Nothing to review").waitFor();
  check(true, "review item can be cleared");

  // Demo data, then offline reload
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: /Accounts & data/ }).click();
  await page.getByRole("button", { name: "Load demo data" }).click();
  await page.getByRole("button", { name: /Tap again/ }).click();
  await page.getByText("Demo data loaded").waitFor();
  await page.goto(url + "#transfers");
  await page.getByRole("button", { name: "Confirm transfer" }).first().waitFor();
  check(true, "demo data shows a transfer suggestion");

  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // let the service worker take control
  await ctx.setOffline(true);
  await page.reload();
  await page.getByText("Swedbank").first().waitFor({ timeout: 5000 });
  check(true, "app reloads and shows data while offline");
  await ctx.setOffline(false);

  // Desktop layout
  const desk = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await desk.goto(url);
  await desk.getByRole("navigation", { name: "Sections" }).waitFor();
  check(await desk.getByRole("navigation", { name: "Phone sections" }).isHidden(), "desktop shows the top tabs, not the phone bar");
  if (process.env.SHOTS) {
    await desk.goto(url + "#dashboard"); await desk.waitForTimeout(300);
    await desk.screenshot({ path: `${process.env.SHOTS}/desktop-dashboard.png`, fullPage: true });
    await page.goto(url + "#quick"); await page.waitForTimeout(300);
    await page.screenshot({ path: `${process.env.SHOTS}/phone-quick.png` });
  }
  await syncScenario(browser, url, check, errors);
  check(errors.length === 0, `no console errors${errors.length ? ": " + errors.join(" | ") : ""}`);
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);

/** Google sign-in and the Sheets API are faked at the network level; the app code is the real build. */
async function syncScenario(browser, url, check, errors) {
  const ID = "1zaJ-x_PTe8rZ_HW3cH_5eK-6JeWatcr";
  const H = {
    Transactions: ["id", "date", "description", "amount", "category", "accountId", "isTransfer", "transferPairId", "createdAt", "deleted", "isValuation", "plannedId", "reviewReason"],
    Accounts: ["id", "name", "type", "startingBalance", "order", "deleted", "monthlyPrincipal", "monthlyInterest", "endDate"],
    Planned: ["id", "name", "kind", "amount", "category", "accountId", "dayOfMonth", "repeat", "month", "deleted", "toAccountId"],
    Budgets: ["category", "monthlyBudget"], Settings: ["key", "value"],
  };
  const tabs = {
    Transactions: [H.Transactions, ["v1t1", "2026-12-01", "Rimi from the Claude app", -12.5, "Groceries", "acc_swed", false, "", "", false, false, "", ""]],
    Accounts: [H.Accounts, ["acc_swed", "Swedbank", "bank", 1850, 0, false, "", "", ""]],
    Planned: [H.Planned], Budgets: [H.Budgets, ["Groceries", 420]], Settings: [H.Settings],
  };
  const unq = (v) => (typeof v === "string" && v.startsWith("'") ? v.slice(1) : v);
  const setRange = (range, values) => {
    const m = range.match(/^(\w+)!A(\d+)/); const t = tabs[m[1]];
    values.forEach((row, i) => { while (t.length < +m[2] + i) t.push([]); t[+m[2] - 1 + i] = row.map(unq); });
  };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem("bt.googleClientId", "test-client.apps.googleusercontent.com"));
  await ctx.route("https://accounts.google.com/gsi/client", (r) => r.fulfill({ contentType: "text/javascript", body: `
    window.google = { accounts: { oauth2: {
      initTokenClient: (c) => ({ callback: c.callback, requestAccessToken() { setTimeout(() => c.callback({ access_token: "fake", expires_in: 3600 }), 10); } }),
      revoke() {} } } };` }));
  await ctx.route("https://sheets.googleapis.com/**", async (r) => {
    const req = r.request(), u = new URL(req.url()), path = decodeURIComponent(u.pathname), body = req.postDataJSON?.() ?? null;
    const json = (x) => r.fulfill({ contentType: "application/json", body: JSON.stringify(x) });
    if (path.endsWith(ID) && req.method() === "GET") return json(u.searchParams.get("fields") === "properties.title" ? { properties: { title: "Budget Tracker Data" } } : { sheets: Object.keys(tabs).map((title) => ({ properties: { title } })) });
    if (path.endsWith("values:batchGet")) return json({ valueRanges: u.searchParams.getAll("ranges").map((x) => ({ values: tabs[x.split("!")[0]].filter((row) => row.length) })) });
    if (path.endsWith("values:batchUpdate")) { body.data.forEach((d) => setRange(d.range, d.values)); return json({}); }
    if (path.endsWith("values:batchClear")) { body.ranges.forEach((x) => { const m = x.match(/^(\w+)!A(\d+):[A-Z](\d+)/); for (let i = +m[2]; i <= +m[3]; i++) tabs[m[1]][i - 1] = []; }); return json({}); }
    if (path.endsWith(":append")) { tabs.Transactions.push(...body.values.map((row) => row.map(unq))); return json({}); }
    return r.fulfill({ status: 400, body: "unhandled " + path });
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url + "#accounts");
  await page.getByPlaceholder("https://docs.google.com/spreadsheets/d/…").fill(`https://docs.google.com/spreadsheets/d/${ID}/edit`);
  await page.getByRole("button", { name: "Connect this sheet" }).click();
  await page.getByText("Syncing with Budget Tracker Data").waitFor();
  await page.getByText(/Synced /).first().waitFor();
  await page.goto(url + "#dashboard");
  await page.getByText("Swedbank").first().waitFor({ timeout: 5000 });
  check(true, "sync: the Claude app's sheet loads into the app");
  await page.goto(url + "#quick");
  await page.getByLabel("Amount").fill("7");
  await page.getByRole("button", { name: "Save" }).click();
  for (let i = 0; i < 40 && !tabs.Transactions.some((r) => r[3] === -7); i++) await page.waitForTimeout(250);
  check(tabs.Transactions.some((r) => r[3] === -7 && r[2] === "Groceries"), "sync: a quick add reaches the sheet within seconds");
  tabs.Transactions[1][2] = "Edited in the Claude app";
  await page.getByRole("button", { name: /Synced|Syncing/ }).first().click();
  await page.getByRole("button", { name: "Sync now" }).click();
  await page.goto(url + "#transactions");
  await page.getByText("Edited in the Claude app").waitFor({ timeout: 8000 });
  check(true, "sync: an edit made in the sheet shows up in the app");
  if (process.env.SHOTS) { await page.goto(url + "#accounts"); await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOTS}/sync-card.png`, fullPage: true }); }
  await ctx.close();
}
