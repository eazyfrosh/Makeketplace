// Local production UI check with fictional identities and mocked access/payment APIs.
// Never points at production and never submits a real payment.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.EAZYTOOL_TEST_URL ?? "http://127.0.0.1:3111";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname), "Use a local test server only.");
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) });
const failures = [];
const checks = [];
async function scenario(name, fn) {
  try { await fn(); checks.push(name); console.log(`PASS ${name}`); }
  catch (error) { failures.push(`${name}: ${error.message}`); console.error(`FAIL ${name}: ${error.message}`); }
}
async function workspace({ active = true, signedIn = true, offline = false, width = 390 } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  let checkouts = 0; let statuses = 0; let unavailable = offline;
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  if (signedIn) await context.addInitScript(() => {
    const user = { id: "subscription-ui-member", uid: "subscription-ui-member", email: "member@example.test", name: "Demo Member", role: "customer", createdAt: "2026-12-01T00:00:00.000Z" };
    localStorage.setItem("nexova_users", JSON.stringify([user]));
    sessionStorage.setItem("nexova_demo_session", user.uid);
    localStorage.setItem("eazytool_subscription_invite_dismissed_until", String(Date.now() + 86400000));
  });
  await page.route("**/api/subscriptions/status", async route => {
    statuses++;
    await route.fulfill({ status: unavailable ? 503 : 200, json: unavailable ? { error: "Unavailable" } : { isSubscribed: active, isAdmin: false, planName: active ? "All Access" : null, expiresAt: active ? "2099-12-01T00:00:00.000Z" : null, includedTools: active ? ["*"] : [] } });
  });
  await page.route("**/api/subscriptions/initialize", async route => { checkouts++; await route.fulfill({ status: 503, json: { error: "Mock checkout only" } }); });
  return { context, page, errors, checkoutCount: () => checkouts, statusCount: () => statuses, recover: () => { unavailable = false; } };
}
try {
  await scenario("Subscribed pricing shows dashboard actions, direct tool links and no checkout", async () => {
    const h = await workspace();
    try {
      await h.page.goto(`${base}/pricing`);
      await h.page.getByRole("heading", { name: "Already subscribed", exact: true }).first().waitFor();
      assert.equal(await h.page.getByRole("button", { name: /^Subscribe for/ }).count(), 0);
      const action = h.page.getByRole("button", { name: "Already subscribed — Go to dashboard", exact: true }).first();
      assert.equal(await action.isEnabled(), true);
      assert.equal(await h.page.getByRole("link", { name: "Email Flashing", exact: true }).getAttribute("href"), "/platform/email-designer");
      assert.equal(await h.page.getByRole("link", { name: "Website Builder", exact: true }).getAttribute("href"), "/services/premium-templates#templates");
      const overflow = await h.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(overflow <= 2, `Mobile overflow: ${overflow}px`);
      await action.click(); await h.page.waitForURL("**/dashboard");
      assert.equal(h.checkoutCount(), 0); assert.deepEqual(h.errors, []);
    } finally { await h.context.close(); }
  });
  await scenario("Services show included badges and open links while Coming Soon stays disabled", async () => {
    const h = await workspace({ width: 1440 });
    try {
      await h.page.goto(`${base}/services`);
      await h.page.getByRole("heading", { name: "Already subscribed", exact: true }).waitFor();
      await h.page.getByRole("link", { name: "Open service", exact: true }).first().waitFor();
      assert.equal(await h.page.getByRole("link", { name: "Get access", exact: true }).count(), 0);
      assert.ok(await h.page.getByText("Included in your subscription", { exact: true }).count() >= 7);
      const openLinks = await h.page.getByRole("link", { name: "Open service", exact: true }).evaluateAll(links => links.map(link => link.getAttribute("href")));
      for (const href of ["/platform/banking-platform", "/platform/email-designer", "/services/premium-templates#templates"]) assert.ok(openLinks.includes(href), href);
      assert.equal(await h.page.getByRole("button", { name: "Coming soon", exact: true }).isDisabled(), true);
      assert.equal(h.statusCount(), 1, "Cards must share one access request");
      await h.page.goto(`${base}/services/banking-platform`);
      await h.page.getByRole("link", { name: "Open service", exact: true }).first().waitFor();
      assert.equal(await h.page.getByRole("link", { name: "Open service", exact: true }).first().getAttribute("href"), "/platform/banking-platform");
      assert.deepEqual(h.errors, []);
    } finally { await h.context.close(); }
  });
  await scenario("Expired or unsubscribed accounts can still choose a paid plan", async () => {
    const h = await workspace({ active: false });
    try {
      await h.page.goto(`${base}/pricing`);
      const button = h.page.getByRole("button", { name: /^Subscribe for 6 months/ });
      await button.waitFor();
      await h.page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent.includes('Choose 6 months') && !button.disabled));
      assert.equal(await h.page.getByRole("heading", { name: "Already subscribed", exact: true }).count(), 0);
      await button.click(); await h.page.getByText("Mock checkout only", { exact: true }).waitFor();
      assert.equal(h.checkoutCount(), 1); assert.deepEqual(h.errors, []);
    } finally { await h.context.close(); }
  });
  await scenario("Signed-out checkout still requires login", async () => {
    const h = await workspace({ signedIn: false });
    try {
      await h.page.goto(`${base}/pricing`);
      const button = h.page.getByRole("button", { name: /^Subscribe for 1 month/ });
      await button.waitFor(); await button.click(); await h.page.waitForURL("**/auth/login?next=/pricing");
      assert.equal(h.checkoutCount(), 0); assert.equal(h.statusCount(), 0); assert.deepEqual(h.errors, []);
    } finally { await h.context.close(); }
  });
  await scenario("An unavailable status check blocks checkout and can be retried", async () => {
    const h = await workspace({ offline: true });
    try {
      await h.page.goto(`${base}/pricing`);
      await h.page.getByRole("button", { name: "Check subscription again", exact: true }).waitFor();
      assert.equal(await h.page.getByRole("button", { name: /^Subscribe for 1 month/ }).isDisabled(), true);
      h.recover(); await h.page.getByRole("button", { name: "Check subscription again", exact: true }).click();
      await h.page.getByRole("heading", { name: "Already subscribed", exact: true }).first().waitFor();
      assert.equal(h.checkoutCount(), 0); assert.deepEqual(h.errors, []);
    } finally { await h.context.close(); }
  });
} finally { await browser.close(); }
if (failures.length) throw Error(failures.join("\n"));
console.log(`${checks.length} local browser scenarios passed. No real payments submitted.`);
