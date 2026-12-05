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
  check(errors.length === 0, `no console errors${errors.length ? ": " + errors.join(" | ") : ""}`);
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
