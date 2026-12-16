import assert from "node:assert/strict";
import { chromium } from "playwright";
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const base = process.env.EAZYTOOL_TEST_URL ?? "http://127.0.0.1:3112";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const browser = await chromium.launch({ headless: true, channel: "chrome" });
const image = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#1998d4" } }).png().toBuffer();
const savedImage = `data:image/jpeg;base64,${(await sharp(image).resize(256, 256).jpeg().toBuffer()).toString("base64")}`;
const screenshotDir = process.env.EAZYTOOL_PHOTO_SCREENSHOT_DIR;
if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 950 } });
    await context.addInitScript(() => {
      const user = { id: "photo-demo", uid: "photo-demo", name: "Demo Member", email: "demo@example.test", role: "customer", createdAt: "2026-12-01T00:00:00.000Z" };
      localStorage.setItem("nexova_users", JSON.stringify([user])); sessionStorage.setItem("nexova_demo_session", user.uid);
      localStorage.setItem("nexova_banking_session", "test-only-profile-session");
      for (const id of ["banking", "banking-settings"]) localStorage.setItem(`eazytool_pointing_auto_v1:${id}`, "shown");
      for (const key of ["eazytool_telegram_channel_dismissed_until", "eazytool_subscription_invite_dismissed_until"]) localStorage.setItem(key, String(Date.now() + 86400000));
      localStorage.setItem("eazytool_analytics_consent_v1", "rejected"); localStorage.setItem("eazytool_marketing_consent_v1", "rejected");
    });
    const page = await context.newPage(), errors = [], unexpectedWrites = [];
    let photoURL = "", uploads = 0, failUpload = false, synced = true;
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== new URL(base).origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (url.pathname === "/api/banking/profile/photo") {
        assert.equal(request.headers()["x-banking-session"], "test-only-profile-session");
        if (failUpload) return route.fulfill({ status: 500, json: { error: "Photo save failed. Try again." } });
        if (request.method() === "POST") { assert.match(request.headers()["content-type"], /^multipart\/form-data; boundary=/); uploads++; photoURL = savedImage; }
        else { assert.equal(request.method(), "DELETE"); photoURL = ""; }
        return route.fulfill({ json: { photoURL, novaBankSynced: synced, syncWarning: synced ? null : "Picture saved. NovaBank synchronization is pending." } });
      }
      if (request.method() !== "GET") { unexpectedWrites.push(url.pathname); return route.fulfill({ status: 503, json: { error: "Test blocks writes" } }); }
      if (url.pathname === "/api/subscriptions/status") return route.fulfill({ json: { isSubscribed: true, isAdmin: false, planName: "All Access", expiresAt: "2099-01-01", includedTools: ["*"] } });
      if (url.pathname === "/api/subscriptions/access") return route.fulfill({ json: { allowed: true } });
      if (url.pathname === "/api/banking/auth/status") return route.fulfill({ json: { hasAccount: true, sessionValid: true } });
      if (url.pathname === "/api/banking/account") return route.fulfill({ json: { account: { id: "a", accountNumber: "1234567890", name: "Current Account", balance: 0, currency: "USD", status: "active" }, accounts: [], card: {}, transactions: [], hasPin: false, novaBankSynced: synced, profile: { firstName: "Demo", lastName: "Member", email: "demo@example.test", photoURL } } });
      return route.fulfill({ json: {} });
    });
    await page.goto(base + "/platform/banking-platform/settings");
    const section = page.getByRole("region", { name: "Profile picture", exact: true });
    const input = page.getByLabel("Choose profile picture", { exact: true });
    await input.setInputFiles({ name: "invalid.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") });
    await section.getByRole("alert").waitFor(); assert.equal(uploads, 0);
    await input.setInputFiles({ name: "demo.png", mimeType: "image/png", buffer: image });
    await section.getByRole("img").waitFor(); assert.equal(uploads, 0, "Preview never saves without confirmation");
    await section.getByRole("button", { name: "Cancel", exact: true }).click(); assert.equal(await section.getByRole("img").count(), 0);
    await input.setInputFiles({ name: "demo.png", mimeType: "image/png", buffer: image });
    failUpload = true;
    await section.getByRole("button", { name: "Save picture", exact: true }).click();
    await section.getByRole("alert").waitFor(); assert.equal(await section.getByRole("img").count(), 1, "Failed saves keep the preview for retry");
    failUpload = false;
    await section.getByRole("button", { name: "Save picture", exact: true }).click();
    await section.getByRole("button", { name: "Remove picture", exact: true }).waitFor(); assert.equal(uploads, 1);
    await page.reload(); await section.getByRole("button", { name: "Change picture", exact: true }).waitFor();
    assert.equal(await section.getByRole("img").getAttribute("src"), savedImage);
    const box = await section.boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= width);
    if (screenshotDir) { await section.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(screenshotDir, `profile-picture-${width}.png`) }); }
    synced = false;
    await input.setInputFiles({ name: "replacement.png", mimeType: "image/png", buffer: image });
    await section.getByRole("button", { name: "Save picture", exact: true }).click();
    await page.getByText("Picture saved. NovaBank synchronization is pending.", { exact: true }).waitFor();
    await section.getByRole("button", { name: "Remove picture", exact: true }).click();
    await section.getByRole("button", { name: "Upload picture", exact: true }).waitFor();
    assert.equal(await section.getByRole("img").count(), 0); assert.equal(photoURL, "");
    assert.deepEqual(errors, []); assert.deepEqual(unexpectedWrites, []);
    console.log(`PASS ${width}px: validation, preview, cancel, save failure, retry, refresh persistence, replacement, sync warning and removal`);
    await context.close();
  }
} finally { await browser.close(); }
