import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.EAZYTOOL_TEST_URL ?? "http://127.0.0.1:3112";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname), "Use a local test server only.");
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) });
const screenshots = process.env.EAZYTOOL_GUIDE_SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });
const failures = []; const passed = [];
async function scenario(name, work) { if (process.env.EAZYTOOL_TOUR_TEST_FILTER && !name.includes(process.env.EAZYTOOL_TOUR_TEST_FILTER)) return; try { await work(); passed.push(name); console.log(`PASS ${name}`); } catch (error) { failures.push(`${name}: ${error.message}`); console.error(`FAIL ${name}: ${error.message}`); } }
async function workspace({ width = 390, signedIn = false, prompts = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  await context.addInitScript(({ signedIn, prompts }) => {
    if (!prompts) for (const key of ["eazytool_telegram_channel_dismissed_until", "eazytool_subscription_invite_dismissed_until"]) localStorage.setItem(key, String(Date.now() + 86400000));
    if (signedIn) { const user = { id: "tour-demo", uid: "tour-demo", name: "Demo Member", email: "demo@example.test", role: "customer", createdAt: "2026-12-01T00:00:00.000Z" }; localStorage.setItem("nexova_users", JSON.stringify([user])); sessionStorage.setItem("nexova_demo_session", user.uid); }
  }, { signedIn, prompts });
  const page = await context.newPage(); const errors = []; const writes = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/**", async route => {
    const request = route.request(); const url = new URL(request.url());
    if (request.method() !== "GET") { writes.push(url.pathname); await route.fulfill({ status: 503, json: { error: "No writes in tour tests" } }); return; }
    if (url.pathname === "/api/subscriptions/status") await route.fulfill({ json: { isSubscribed: signedIn, isAdmin: false, planName: signedIn ? "All Access" : null, expiresAt: "2099-01-01", includedTools: signedIn ? ["*"] : [] } });
    else if (url.pathname === "/api/subscriptions/access") await route.fulfill({ json: { allowed: true } });
    else if (url.pathname === "/api/wallet") await route.fulfill({ json: { wallet: { balanceMinor: 0, heldMinor: 0 }, recentTransactions: [], limits: { minimumDepositMinor: 100000, maximumSingleDepositMinor: 100000000 } } });
    else if (url.pathname === "/api/email-flash/templates") await route.fulfill({ json: { templates: [], sender: { address: "noreply@example.test", displayName: "EazyTool", configured: false } } });
    else if (url.pathname === "/api/email-flash/history") await route.fulfill({ json: { sends: [] } });
    else await route.continue();
  });
  return { page, context, errors, writes };
}
const bubble = page => page.locator('[data-pointing-tour] [role="dialog"]');
async function title(page, name) { await bubble(page).getByRole("heading", { name, exact: true }).waitFor(); }
async function begin(page, route) { await page.goto(base + route); await page.getByRole("button", { name: "Start pointing tour", exact: true }).click(); }
async function next(page) { await bubble(page).getByRole("button", { name: "Next step", exact: true }).click(); }
async function aligned(page, selector) {
  await page.waitForFunction(selector => {
    const target = document.querySelector(selector); const highlight = document.querySelector("[data-tour-highlight]");
    if (!target || !highlight) return false;
    const a = target.getBoundingClientRect(), b = highlight.getBoundingClientRect();
    return Math.abs(a.left - 6 - b.left) < 2 && Math.abs(a.width + 12 - b.width) < 2;
  }, selector);
}
async function fits(page) { const r = await bubble(page).boundingBox(); const v = page.viewportSize(); assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= v.width + 1 && r.y + r.height <= v.height + 1, JSON.stringify(r)); }
try {
  await scenario("Automatic phone guide starts without a click, stays dismissed and can be replayed", async () => {
    const h = await workspace();
    try {
      await h.page.goto(base + "/services"); await title(h.page, "Type the task you want to do");
      await aligned(h.page, '[data-tour="service-search"]'); await fits(h.page);
      if (screenshots) await h.page.screenshot({ path: path.join(screenshots, "automatic-guide-mobile.png") });
      await next(h.page); await bubble(h.page).getByRole("button", { name: "Skip guide", exact: true }).click();
      await h.page.waitForTimeout(1400); assert.equal(await bubble(h.page).count(), 0);
      await h.page.reload(); await h.page.waitForTimeout(1700); assert.equal(await bubble(h.page).count(), 0);
      await h.page.getByRole("button", { name: "Start pointing tour", exact: true }).click(); await title(h.page, "Narrow the list");
      await h.page.keyboard.press("Escape");
      // Navigate without using a tour link: a new page gets its own first-visit guide.
      await h.page.getByRole("link", { name: "EazyTool home", exact: true }).click(); await title(h.page, "Find a service here");
      assert.deepEqual(h.errors, []); assert.deepEqual(h.writes, []);
    } finally { await h.context.close(); }
  });
  await scenario("Automatic desktop guide waits for typing and open help before starting", async () => {
    const h = await workspace({ width: 1440 });
    try {
      await h.page.goto(base + "/services");
      const search = h.page.locator('[data-tour="service-search"]'); await search.fill("email");
      await h.page.waitForTimeout(1500); assert.equal(await bubble(h.page).count(), 0);
      assert.equal(await search.evaluate(node => node === document.activeElement), true);
      await h.page.getByRole("button", { name: "Show steps: Get started with EazyTool", exact: true }).click();
      await h.page.waitForTimeout(1400); assert.equal(await bubble(h.page).count(), 0);
      await h.page.keyboard.press("Escape"); await title(h.page, "Type the task you want to do");
      await fits(h.page); assert.equal(await search.inputValue(), "email");
      for (let step = 1; step < 5; step++) await next(h.page);
      await bubble(h.page).getByRole("button", { name: "Finish tour", exact: true }).click();
      await h.page.reload(); await h.page.waitForTimeout(1500); assert.equal(await bubble(h.page).count(), 0);
      assert.deepEqual(h.errors, []); assert.deepEqual(h.writes, []);
    } finally { await h.context.close(); }
  });
  await scenario("Automatic guide waits for delayed account controls and works without browser storage", async () => {
    const h = await workspace({ signedIn: true });
    try {
      await h.page.route("**/api/wallet", async route => { await new Promise(resolve => setTimeout(resolve, 1900)); await route.fulfill({ json: { wallet: { balanceMinor: 0, heldMinor: 0 }, recentTransactions: [], limits: { minimumDepositMinor: 100000, maximumSingleDepositMinor: 100000000 } } }); });
      await h.page.goto(base + "/wallet"); await h.page.waitForTimeout(1100); assert.equal(await bubble(h.page).count(), 0);
      await title(h.page, "Check available wallet funds"); await aligned(h.page, '[data-tour="wallet-balance"]');
      await h.page.keyboard.press("Escape");
      // A denied optional storage API must not crash or repeatedly reopen a guide.
      await h.page.evaluate(() => {
        const read = Storage.prototype.getItem, write = Storage.prototype.setItem;
        Storage.prototype.getItem = function (key) { if (key.startsWith("eazytool_pointing")) throw new Error("Storage unavailable"); return read.call(this, key); };
        Storage.prototype.setItem = function (key, value) { if (key.startsWith("eazytool_pointing")) throw new Error("Storage unavailable"); write.call(this, key, value); };
      });
      await h.page.getByRole("link", { name: "EazyTool home", exact: true }).click(); await title(h.page, "Find a service here");
      await bubble(h.page).getByRole("button", { name: "Skip guide", exact: true }).click();
      await h.page.waitForTimeout(1500); assert.equal(await bubble(h.page).count(), 0);
      assert.deepEqual(h.errors, []); assert.deepEqual(h.writes, []);
    } finally { await h.context.close(); }
  });
  await scenario("Spotlight follows the real field while typing and restores keyboard focus on exit", async () => {
    const h = await workspace();
    try {
      await begin(h.page, "/services"); await title(h.page, "Type the task you want to do");
      await aligned(h.page, '[data-tour="service-search"]'); assert.equal(await h.page.locator("[data-tour-arrow]").count(), 1);
      await h.page.locator('[data-tour="service-search"]').fill("email");
      assert.equal(await h.page.locator('[data-tour="service-search"]').inputValue(), "email");
      await next(h.page); await title(h.page, "Narrow the list"); await aligned(h.page, '[data-tour="service-filters"]');
      await bubble(h.page).getByRole("button", { name: "Back", exact: true }).click(); await title(h.page, "Type the task you want to do");
      await fits(h.page); if (screenshots) await h.page.screenshot({ path: path.join(screenshots, "pointing-mobile.png") });
      await h.page.keyboard.press("Escape"); await bubble(h.page).waitFor({ state: "hidden" });
      assert.equal(await h.page.getByRole("button", { name: "Start pointing tour", exact: true }).evaluate(node => node === document.activeElement), true);
      assert.equal(await h.page.locator('[data-tour="service-search"]').inputValue(), "email");
      assert.deepEqual(h.errors, []); assert.deepEqual(h.writes, []);
    } finally { await h.context.close(); }
  });
  await scenario("Following an indicated link continues on the next page and unrelated navigation exits", async () => {
    const h = await workspace({ width: 1440 });
    try {
      await begin(h.page, "/services"); await h.page.locator('[data-tour="service-search"]').fill("email");
      await next(h.page); await next(h.page); await title(h.page, "See what a service does");
      await h.page.locator('[data-tour="service-learn"]').first().click(); await h.page.waitForURL("**/services/email-designer");
      await title(h.page, "Review the available features"); await next(h.page); await title(h.page, "Open the service");
      await h.page.locator('[data-tour="service-open"]').first().click(); await h.page.waitForURL("**/pricing");
      await title(h.page, "Compare monthly access");
      await aligned(h.page, '[data-tour="billing-option-monthly"]'); await fits(h.page);
      if (screenshots) await h.page.screenshot({ path: path.join(screenshots, "pointing-desktop.png") });
      await h.page.getByRole("link", { name: "EazyTool home", exact: true }).click(); await h.page.waitForURL(base + "/");
      await bubble(h.page).waitFor({ state: "hidden" }); assert.deepEqual(h.errors, []); assert.deepEqual(h.writes, []);
    } finally { await h.context.close(); }
  });
  await scenario("Wallet amount appears only after the user opens Add funds; tour never initializes payment", async () => {
    const h = await workspace({ signedIn: true });
    try {
      await h.page.goto(base + "/wallet"); await h.page.locator('[data-tour="wallet-fund"]').waitFor();
      await h.page.getByRole("button", { name: "Start pointing tour", exact: true }).click();
      await title(h.page, "Check available wallet funds"); await next(h.page); await title(h.page, "Open the funding form");
      await next(h.page); await title(h.page, "Enter an amount in naira");
      await bubble(h.page).getByText(/Waiting for this control/).waitFor(); assert.equal(await h.page.locator("[data-tour-highlight]").count(), 0);
      await bubble(h.page).getByRole("button", { name: "Back", exact: true }).click();
      await h.page.locator('[data-tour="wallet-fund"]').click(); await title(h.page, "Enter an amount in naira");
      await aligned(h.page, "#wallet-amount"); await h.page.locator("#wallet-amount").fill("1500");
      await next(h.page); await title(h.page, "Review before secure payment");
      assert.deepEqual(h.writes, []); await h.page.keyboard.press("Escape");
      assert.equal(await h.page.locator("#wallet-amount").inputValue(), "1500"); assert.deepEqual(h.errors, []);
    } finally { await h.context.close(); }
  });
  await scenario("Phone email tabs reveal the actual controls without losing the design", async () => {
    const h = await workspace({ signedIn: true, width: 390 });
    try {
      await h.page.goto(base + "/platform/email-designer"); await h.page.locator('[data-tour="email-presets"]').waitFor();
      await h.page.getByRole("button", { name: "Start pointing tour", exact: true }).click(); await next(h.page);
      await title(h.page, "Open the editing workspace"); await h.page.locator('[data-tour="email-edit-tab"]').click();
      await title(h.page, "Name your saved design"); await h.page.locator('[data-tour="email-field-design-name"] input').fill("Fictional demo design");
      await next(h.page); await title(h.page, "Set the email subject"); await aligned(h.page, '[data-tour="email-field-subject-line"] input');
      await next(h.page); await h.page.locator('[data-tour="email-preview-tab"]').click(); await title(h.page, "Review the complete message");
      await next(h.page); await title(h.page, "Save your design");
      await next(h.page); await h.page.locator('[data-tour="email-send-tab"]').click(); await title(h.page, "Test before sending to a recipient");
      await fits(h.page); assert.deepEqual(h.writes, []);
      await bubble(h.page).getByRole("button", { name: "Finish tour", exact: true }).click();
      assert.deepEqual(h.errors, []);
    } finally { await h.context.close(); }
  });
  await scenario("Written help can launch a tour and reopen without overlapping it", async () => {
    const h = await workspace();
    try {
      await h.page.goto(base + "/services"); await h.page.getByRole("button", { name: "Show steps: Get started with EazyTool", exact: true }).click();
      await h.page.getByRole("button", { name: "Show me where to click", exact: true }).click(); await title(h.page, "Type the task you want to do");
      await h.page.getByRole("button", { name: "Open help: Get started with EazyTool", exact: true }).click();
      await bubble(h.page).waitFor({ state: "hidden" });
      await h.page.getByRole("dialog", { name: "Get started with EazyTool", exact: true }).waitFor(); assert.deepEqual(h.errors, []);
    } finally { await h.context.close(); }
  });
  await scenario("An airport dropdown stays usable while its control is highlighted", async () => {
    const h = await workspace({ signedIn: true });
    try {
      await h.page.goto(base + "/platform/airline-booking-platform");
      await h.page.locator('[data-tour="flight-from"] button').first().waitFor();
      await h.page.getByRole("button", { name: "Start pointing tour", exact: true }).click();
      await title(h.page, "Choose your departure airport");
      await h.page.locator('[data-tour="flight-from"] button').first().click();
      await h.page.locator('[data-tour="flight-from"] input').fill("LOS");
      await h.page.locator('[data-tour="flight-from"] button').nth(1).click();
      assert.match(await h.page.locator('[data-tour="flight-from"] button').first().textContent(), /LOS/);
      assert.deepEqual(h.errors, []); assert.deepEqual(h.writes, []);
    } finally { await h.context.close(); }
  });
  await scenario("Spotlight repositions on resize and leaves saved progress optional", async () => {
    const h = await workspace({ width: 1440 });
    try {
      await begin(h.page, "/services"); await next(h.page); await title(h.page, "Narrow the list");
      await h.page.setViewportSize({ width: 360, height: 620 }); await fits(h.page); await aligned(h.page, '[data-tour="service-filters"]');
      await h.page.keyboard.press("Escape"); await bubble(h.page).waitFor({ state: "hidden" });
      await h.page.reload(); assert.equal(await bubble(h.page).count(), 0);
      await h.page.getByRole("button", { name: "Start pointing tour", exact: true }).click(); await title(h.page, "Narrow the list");
      await bubble(h.page).getByRole("button", { name: "Start again", exact: true }).click(); await title(h.page, "Type the task you want to do");
      assert.deepEqual(h.errors, []);
    } finally { await h.context.close(); }
  });
  await scenario("Timed promotional prompts stay quiet while the pointing tour is open", async () => {
    const h = await workspace({ prompts: true });
    try {
      await begin(h.page, "/services"); await title(h.page, "Type the task you want to do"); await h.page.waitForTimeout(16_500);
      assert.equal(await h.page.getByRole("dialog").count(), 1);
      await next(h.page); await title(h.page, "Narrow the list"); assert.deepEqual(h.errors, []);
    } finally { await h.context.close(); }
  });
  await scenario("An unavailable service points to the Coming soon badge, not a purchase button", async () => {
    const h = await workspace();
    try {
      await begin(h.page, "/services/sms-messaging"); await title(h.page, "This service is coming soon");
      assert.equal(await h.page.locator('[data-tour="service-status"]').textContent(), "Coming soon");
      await aligned(h.page, '[data-tour="service-status"]');
      await next(h.page); await title(h.page, "Read the availability guide");
      assert.deepEqual(h.errors, []); assert.deepEqual(h.writes, []);
    } finally { await h.context.close(); }
  });
} finally { await browser.close(); }
if (failures.length) throw Error(failures.join("\n"));
console.log(`${passed.length} pointing-tour browser scenarios passed. No payments, saves or emails were submitted.`);
