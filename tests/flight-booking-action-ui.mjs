import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

// Build with NEXT_PUBLIC_GA_MEASUREMENT_ID set to exercise the real consent UI.
// Optional tracking is rejected, external traffic and all API writes are blocked.
const base = process.env.EAZYTOOL_TEST_URL ?? "http://127.0.0.1:3112";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome" });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const errors = [], writes = [];
const screenshotDir = process.env.EAZYTOOL_FLIGHT_SCREENSHOT_DIR;
if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
await context.addInitScript(() => {
  const user = { id: "layout-demo", uid: "layout-demo", email: "demo@example.test", name: "Demo Member", role: "customer", createdAt: "2026-12-01T00:00:00.000Z" };
  localStorage.setItem("nexova_users", JSON.stringify([user]));
  sessionStorage.setItem("nexova_demo_session", user.uid);
  for (const key of ["eazytool_telegram_channel_dismissed_until", "eazytool_subscription_invite_dismissed_until"]) localStorage.setItem(key, String(Date.now() + 86400000));
  for (const id of ["flight-search", "flight-workspace", "services"]) localStorage.setItem(`eazytool_pointing_auto_v1:${id}`, "shown");
  localStorage.setItem("eazytool_analytics_consent_v1", "rejected");
  localStorage.setItem("eazytool_marketing_consent_v1", "rejected");
});
const page = await context.newPage();
page.on("pageerror", error => errors.push(error.message));
await page.route("**/*", async route => {
  const request = route.request(), url = new URL(request.url());
  if (url.origin !== new URL(base).origin) return route.abort();
  if (!url.pathname.startsWith("/api/")) return route.continue();
  if (request.method() !== "GET") { writes.push(url.pathname); return route.fulfill({ status: 503, json: { error: "Test blocks writes" } }); }
  if (url.pathname === "/api/subscriptions/status") return route.fulfill({ json: { isSubscribed: true, isAdmin: false, planName: "All Access", expiresAt: "2099-12-01", includedTools: ["*"] } });
  if (url.pathname === "/api/subscriptions/access") return route.fulfill({ json: { allowed: true } });
  if (url.pathname === "/api/wallet") return route.fulfill({ json: { wallet: { balanceMinor: 0, heldMinor: 0 }, recentTransactions: [], limits: { minimumDepositMinor: 100000, maximumSingleDepositMinor: 100000000 } } });
  if (url.pathname === "/api/service-chat-settings") return route.fulfill({ json: { settings: { whatsappEnabled: false, whatsappNumber: "", telegramEnabled: false, telegramUrl: "", liveChatEnabled: false, liveChatEmbedCode: "" } } });
  return route.fulfill({ json: {} });
});
const button = page.getByRole("button", { name: "Continue to booking", exact: true });
async function checkClear(label) {
  await button.waitFor({ state: "visible" });
  await page.waitForFunction(() => {
    const bar = document.querySelector("[data-flight-booking-action]");
    return bar && Math.abs(bar.getBoundingClientRect().height - parseFloat(document.documentElement.style.getPropertyValue("--flight-booking-action-height"))) < 1;
  });
  const result = await button.evaluate(node => {
    const a = node.getBoundingClientRect();
    const overlaps = [...document.querySelectorAll('.mobile-task-nav, .cookie-preferences-launcher, .support-chat-launcher, .service-contact-launchers, .service-contact-frame')].filter(other => {
      const b = other.getBoundingClientRect();
      return b.width && b.height && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    }).map(other => other.className);
    const hittable = [[a.left + 12, a.top + 12], [a.right - 12, a.top + 12], [a.left + a.width / 2, a.top + a.height / 2], [a.right - 12, a.bottom - 12]].every(([x, y]) => node.contains(document.elementFromPoint(x, y)));
    return { fits: a.left >= 0 && a.right <= innerWidth + 1 && a.top >= 0 && a.bottom <= innerHeight, overlaps, hittable, overflow: document.documentElement.scrollWidth > innerWidth };
  });
  assert.deepEqual(result, { fits: true, overlaps: [], hittable: true, overflow: false }, label + ": " + JSON.stringify(result));
  await button.click({ trial: true });
  console.log("PASS " + label);
}
try {
  await page.goto(base + "/platform/airline-booking-platform/search?from=LOS&to=LHR&departureDate=2027-01-15&tripType=one_way&price=85");
  await page.getByRole("button", { name: "Select", exact: true }).first().waitFor();
  assert.equal(await button.count(), 0, "No booking action until a flight is selected");
  await page.getByRole("button", { name: "Select", exact: true }).first().click();
  await page.getByRole("button", { name: "Cookie preferences", exact: true }).waitFor();
  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 499, height: 780 }, { width: 768, height: 800 }, { width: 1024, height: 650 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await checkClear(`${viewport.width}px viewport`);
    if (screenshotDir && [390, 1440].includes(viewport.width)) await page.screenshot({ path: path.join(screenshotDir, `booking-${viewport.width}.png`) });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "20px"; });
  await checkClear("Phone with enlarged text");
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; window.scrollTo(0, document.body.scrollHeight); });
  await checkClear("Scrolled to page end");
  // Existing consent controls still work and the action remains clear after closing.
  await page.getByRole("button", { name: "Cookie preferences", exact: true }).click();
  await page.getByRole("heading", { name: "Choose optional cookies" }).waitFor();
  await page.getByRole("button", { name: "Reject optional cookies", exact: true }).click();
  await checkClear("After changing consent preferences");
  await button.click();
  await page.waitForURL("**/booking/passengers");
  await page.waitForFunction(() => !document.documentElement.style.getPropertyValue("--flight-booking-action-height"));
  assert.equal(await page.locator("[data-flight-booking-action]").count(), 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(writes, []);
  console.log("PASS Continue opens passenger details and clears the reserved space; no errors or API writes");
} finally { await browser.close(); }
