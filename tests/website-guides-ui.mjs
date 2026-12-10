import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.EAZYTOOL_TEST_URL ?? "http://127.0.0.1:3112";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Use a local test server only.");
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) });
const screenshots = process.env.EAZYTOOL_GUIDE_SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });
const passed = []; const failures = [];
async function check(name, work) {
  try { await work(); passed.push(name); console.log(`PASS ${name}`); }
  catch (error) { failures.push(`${name}: ${error.message}`); console.error(`FAIL ${name}: ${error.message}`); }
}
async function session(width = 390) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  await context.addInitScript(() => {
    for (const key of ["eazytool_subscription_invite_dismissed_until", "eazytool_telegram_channel_dismissed_until"]) localStorage.setItem(key, String(Date.now() + 86400000));
  });
  const page = await context.newPage(); const errors = []; const writes = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => { if (request.url().startsWith(base + "/api/") && request.method() !== "GET") writes.push(request.url()); });
  return { page, context, errors, writes };
}
async function noOverflow(page) { const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); assert.ok(overflow <= 2, `Horizontal overflow: ${overflow}px`); }
try {
  await check("Guide center is searchable, has an empty state, and exposes all guide pages", async () => {
    const h = await session(1440);
    try {
      await h.page.goto(`${base}/help`);
      await h.page.getByRole("heading", { name: "What would you like to do?", exact: true }).waitFor();
      const guides = h.page.locator('main a[href^="/help/"]');
      const links = await guides.evaluateAll(nodes => [...new Set(nodes.map(node => node.getAttribute("href")))]);
      assert.equal(links.length, 17);
      const search = h.page.getByRole("textbox", { name: "Search step-by-step guides" });
      await search.fill("Layover"); await h.page.getByRole("link", { name: /Create a sample flight itinerary/ }).waitFor();
      await search.fill("zzzz-no-matching-guide"); await h.page.getByText("No guides match that search", { exact: true }).waitFor();
      await h.page.getByRole("button", { name: "Show all guides", exact: true }).click();
      if (screenshots) await h.page.screenshot({ path: path.join(screenshots, "guide-center-desktop.png"), fullPage: true });
      for (const href of links) { const response = await h.page.goto(base + href); assert.equal(response.status(), 200, href); await h.page.getByRole("navigation", { name: "Guide steps", exact: true }).waitFor(); }
      assert.deepEqual(h.errors, []); assert.deepEqual(h.writes, []);
    } finally { await h.context.close(); }
  });
  await check("Back, Next, numbered jumps, restart and tab-local reading position work", async () => {
    const h = await session();
    try {
      await h.page.goto(`${base}/help/email-designer`);
      const back = h.page.getByRole("button", { name: "Back", exact: true });
      await back.waitFor(); assert.equal(await back.isDisabled(), true);
      await h.page.getByRole("button", { name: "Next step", exact: true }).click();
      await h.page.getByRole("heading", { name: "Write and style your message", exact: true }).waitFor();
      await h.page.reload(); await h.page.getByRole("heading", { name: "Write and style your message", exact: true }).waitFor();
      await h.page.getByRole("button", { name: "Step 4: Save and send yourself a test", exact: true }).click();
      assert.equal(await h.page.getByRole("button", { name: "Step 4: Save and send yourself a test", exact: true }).getAttribute("aria-current"), "step");
      await back.click(); await h.page.getByRole("heading", { name: "Check the live preview", exact: true }).waitFor();
      await h.page.getByRole("button", { name: "Step 6: Check delivery history", exact: true }).click();
      await h.page.getByRole("button", { name: "Start again", exact: true }).click();
      await h.page.getByRole("heading", { name: "Choose an email template", exact: true }).waitFor();
      assert.equal(await h.page.getByRole("link", { name: "Open Email Flashing", exact: true }).getAttribute("href"), "/platform/email-designer");
      await noOverflow(h.page); assert.deepEqual(h.errors, []); assert.deepEqual(h.writes, []);
    } finally { await h.context.close(); }
  });
  await check("Contextual help opens the correct guide, restores focus and closes on navigation", async () => {
    const h = await session(360);
    try {
      await h.page.goto(`${base}/services/logistics-platform`);
      const launcher = h.page.getByRole("button", { name: "Show steps: Create and update shipment tracking", exact: true });
      await launcher.click();
      let dialog = h.page.getByRole("dialog", { name: "Create and update shipment tracking", exact: true });
      await dialog.waitFor();
      await dialog.getByRole("button", { name: "Next step", exact: true }).click();
      await dialog.getByRole("heading", { name: "Fill in shipment details", exact: true }).waitFor();
      const box = await dialog.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= 361 && box.y >= 0 && box.y + box.height <= 901);
      if (screenshots) await h.page.screenshot({ path: path.join(screenshots, "guide-dialog-mobile.png") });
      await h.page.keyboard.press("Escape"); await dialog.waitFor({ state: "hidden" });
      assert.equal(await launcher.evaluate(node => node === document.activeElement), true);
      await launcher.click(); dialog = h.page.getByRole("dialog", { name: "Create and update shipment tracking", exact: true });
      await dialog.getByRole("heading", { name: "Fill in shipment details", exact: true }).waitFor();
      await dialog.getByRole("link", { name: "Browse all step-by-step guides", exact: true }).click();
      await h.page.waitForURL("**/help"); assert.equal(await h.page.getByRole("dialog").count(), 0);
      await noOverflow(h.page); assert.deepEqual(h.errors, []); assert.deepEqual(h.writes, []);
    } finally { await h.context.close(); }
  });
  await check("Help navigation preserves page input and service cards link to their instructions", async () => {
    const h = await session();
    try {
      await h.page.goto(`${base}/services`);
      const search = h.page.getByRole("textbox", { name: "Search services by task or name" });
      await search.fill("email");
      await h.page.getByRole("button", { name: "Open help: Get started with EazyTool", exact: true }).click();
      const dialog = h.page.getByRole("dialog", { name: "Get started with EazyTool", exact: true });
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
      assert.equal(await search.inputValue(), "email");
      assert.equal(await h.page.locator('a[href="/help/email-designer"]').getAttribute("href"), "/help/email-designer");
      const nav = h.page.getByRole("navigation", { name: "Quick navigation", exact: true });
      await nav.getByRole("link", { name: "Help", exact: true }).click(); await h.page.waitForURL("**/help");
      await noOverflow(h.page); assert.deepEqual(h.errors, []); assert.deepEqual(h.writes, []);
    } finally { await h.context.close(); }
  });
  await check("Guide center and page instructions fit phone, tablet and desktop screens", async () => {
    for (const width of [360, 768, 1440]) {
      const h = await session(width);
      try { for (const route of ["/help", "/help/banking-platform", "/pricing"]) { await h.page.goto(base + route); await h.page.locator("h1").first().waitFor(); await noOverflow(h.page); } assert.deepEqual(h.errors, []); }
      finally { await h.context.close(); }
    }
  });
  await check("Timed Telegram and subscription prompts do not interrupt an open guide", async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 900 } });
    try {
      const page = await context.newPage();
      await page.goto(`${base}/services/email-designer`);
      await page.getByRole("button", { name: "Show steps: Design and send an email", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Design and send an email", exact: true });
      await dialog.waitFor();
      await page.waitForTimeout(16_500);
      assert.equal(await page.getByRole("dialog").count(), 1);
      assert.equal(await page.getByRole("link", { name: "Join Telegram channel", exact: true }).count(), 0);
      await dialog.getByRole("button", { name: "Next step", exact: true }).click();
      await dialog.getByRole("heading", { name: "Write and style your message", exact: true }).waitFor();
      await page.keyboard.press("Escape"); await dialog.waitFor({ state: "hidden" });
    } finally { await context.close(); }
  });
} finally { await browser.close(); }
if (failures.length) throw Error(failures.join("\n"));
console.log(`${passed.length} guide browser scenarios passed. No form submissions or payments were made.`);
