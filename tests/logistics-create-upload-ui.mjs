import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createLogisticsHarness } from './helpers/logistics-fixture.mjs';

const base = process.env.EAZYTOOL_TEST_URL ?? 'http://127.0.0.1:3112';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const out = path.resolve('../output/logistics-create-upload'); await mkdir(out, { recursive: true });
// Request-context identity does not require an OIDC environment variable.
// Its SDK authorization is covered by logistics-blob-identity.test.mjs.
const h = createLogisticsHarness({ storageConfigured: false, oidcStoreConfigured: true, oidcIdentityConfigured: false }); h.state.caller.uid = 'shipment-demo';
const small = await sharp({ create: { width: 240, height: 160, channels: 3, background: '#3366cc' } }).png().toBuffer();
const large = Buffer.concat([small, Buffer.alloc(Math.floor(4.7 * 1024 * 1024) - small.length)]);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const errors = [], unexpectedWrites = [], postedImages = [];
await context.addInitScript(() => {
  // Seed the application only, not sandboxed email-preview frames.
  if (window !== window.top) return;
  const user = { id: 'shipment-demo', uid: 'shipment-demo', email: 'demo@example.test', name: 'Demo Member', role: 'customer', createdAt: '2026-12-01T00:00:00Z' };
  localStorage.setItem('nexova_users', JSON.stringify([user])); sessionStorage.setItem('nexova_demo_session', user.uid);
  for (const key of ['eazytool_telegram_channel_dismissed_until', 'eazytool_subscription_invite_dismissed_until']) localStorage.setItem(key, String(Date.now() + 86400000));
  for (const id of ['logistics', 'logistics-workspace', 'shipment-create', 'shipment-new', 'dashboard']) localStorage.setItem('eazytool_pointing_auto_v1:' + id, 'shown');
  localStorage.setItem('eazytool_analytics_consent_v1', 'rejected'); localStorage.setItem('eazytool_marketing_consent_v1', 'rejected');
});
async function fulfillResponse(route, response) { await route.fulfill({ status: response.status, contentType: 'application/json', body: await response.text() }); }
await context.route('**/*', async route => {
  const req = route.request(), url = new URL(req.url());
  const fixtureImage = h.uploads.find(upload => upload.url === url.href);
  if (fixtureImage) return route.fulfill({ contentType: fixtureImage.file.type, body: Buffer.from(await fixtureImage.file.arrayBuffer()) });
  if (url.origin !== base) return route.abort();
  if (!url.pathname.startsWith('/api/')) return route.continue();
  if (url.pathname === '/api/logistics/content-image' && req.method() === 'POST') {
    const request = new Request(req.url(), { method: 'POST', headers: req.headers(), body: req.postDataBuffer() });
    const form = await request.clone().formData(), file = form.get('file'); postedImages.push({ type: file.type, size: file.size });
    return fulfillResponse(route, await h.uploadRoute.POST(request));
  }
  if (url.pathname === '/api/logistics/shipments' && req.method() === 'POST') return fulfillResponse(route, await h.shipmentRoute.POST(new Request(req.url(), { method: 'POST', headers: req.headers(), body: req.postDataBuffer() })));
  if (req.method() !== 'GET') { unexpectedWrites.push(url.pathname); return route.fulfill({ status: 503, json: { error: 'Writes blocked' } }); }
  if (url.pathname === '/api/subscriptions/access') return route.fulfill({ json: { allowed: true, source: 'subscription' } });
  if (url.pathname === '/api/subscriptions/status') return route.fulfill({ json: { isSubscribed: true, isAdmin: false, planName: 'All Access', expiresAt: '2099-01-01', includedTools: ['*'] } });
  if (url.pathname === '/api/wallet') return route.fulfill({ json: { wallet: { balanceMinor: 0, heldMinor: 0 }, recentTransactions: [], limits: { minimumDepositMinor: 100000, maximumSingleDepositMinor: 100000000 } } });
  if (url.pathname.endsWith('/email')) return route.fulfill({ json: { notifications: [], emailConfigured: false } });
  if (url.pathname.endsWith('/messages')) return route.fulfill({ json: { messages: [] } });
  if (url.pathname.startsWith('/api/logistics/shipments/')) return route.fulfill({ json: { shipment: h.records[0], events: h.events } });
  return route.fulfill({ json: {} });
});
const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
try {
  await page.goto(base + '/platform/logistics-platform/shipments/new');
  await page.getByRole('heading', { name: 'Create a shipment', exact: true }).waitFor();
  for (const prefix of ['sender', 'receiver']) {
    const values = { name: prefix === 'sender' ? 'Demo Sender' : 'Demo Receiver', email: prefix + '@example.test', phone: '+420123456789', address: '12 Example Street', city: prefix === 'sender' ? 'Prague' : 'Jakarta', postalCode: '100001' };
    for (const [key, value] of Object.entries(values)) await page.locator(`[name="${prefix}.${key}"]`).fill(value);
    const country = page.locator(`[name="${prefix}.country"]`);
    const options = await country.locator('option:not([disabled])').evaluateAll(nodes => nodes.map(node => node.value));
    assert.ok(options.length >= 248); assert.equal(new Set(options).size, options.length);
    for (const added of ['Czech Republic', 'Indonesia', 'Ghana', 'Philippines', 'Bangladesh', 'Ukraine', 'Maldives', 'Fiji', 'Jamaica', 'Kosovo']) assert.ok(options.includes(added), `${prefix}: ${added}`);
    assert.ok(!options.includes('Nigeria'));
    await country.selectOption(prefix === 'sender' ? 'Czech Republic' : 'Indonesia');
  }
  console.log('PASS Both country selectors cover the world, include Czech Republic and exclude Nigeria');
  for (const [key, value] of Object.entries({ weightKg: '2', lengthCm: '30', widthCm: '20', heightCm: '15', estimatedDeliveryDate: '2027-01-20' })) await page.locator(`[name="${key}"]`).fill(value);
  await page.locator('input[type=file]').setInputFiles({ name: 'package.png', mimeType: 'image/png', buffer: small });
  await page.getByText('Package image ready', { exact: true }).waitFor();
  const originalUrl = await page.locator('[name=contentImageUrl]').inputValue();
  assert.equal(postedImages[0].size, small.length);
  console.log('PASS Active subscriber uploads a small photo without a legacy license');

  h.state.uploadFailure = new h.BlobAccessError();
  await page.locator('input[type=file]').setInputFiles({ name: 'large-photo.png', mimeType: 'image/png', buffer: large });
  await page.getByRole('alert').filter({ hasText: 'temporarily unavailable' }).first().waitFor();
  assert.equal(await page.locator('[name=contentImageUrl]').inputValue(), originalUrl);
  assert.equal(await page.locator('[name="sender.name"]').inputValue(), 'Demo Sender');
  assert.equal(h.records.length, 0);
  h.state.uploadFailure = null;
  await page.locator('input[type=file]').setInputFiles({ name: 'large-photo.png', mimeType: 'image/png', buffer: large });
  await page.waitForFunction(old => document.querySelector('[name=contentImageUrl]')?.value !== old, originalUrl);
  assert.equal(postedImages.at(-1).type, 'image/jpeg'); assert.ok(postedImages.at(-1).size <= 4 * 1024 * 1024);
  assert.equal(await page.locator('[name="sender.name"]').inputValue(), 'Demo Sender');
  console.log('PASS 4.7 MB photo is resized before upload; storage failure preserves details and previous image; retry succeeds');

  // A non-JSON platform 413 is still a readable inline error, not a JSON exception.
  await page.route('**/api/logistics/content-image', route => route.fulfill({ status: 413, contentType: 'text/plain', body: 'FUNCTION_PAYLOAD_TOO_LARGE' }), { times: 1 });
  await page.locator('input[type=file]').setInputFiles({ name: 'package.png', mimeType: 'image/png', buffer: small });
  await page.getByRole('alert').filter({ hasText: 'too large to upload' }).first().waitFor();
  assert.equal(await page.locator('[name="sender.name"]').inputValue(), 'Demo Sender');

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: path.join(out, `shipment-${width}.png`), fullPage: true });
  }
  const expectedUrl = await page.locator('[name=contentImageUrl]').inputValue();
  await page.getByRole('button', { name: 'Create shipment', exact: true }).click();
  await page.waitForURL('**/platform/logistics-platform/shipments/shp_*');
  assert.equal(h.records.length, 1); assert.equal(h.records[0].userId, 'shipment-demo');
  assert.equal(h.records[0].package.contentImageUrl, expectedUrl); assert.equal(h.records[0].sender.name, 'Demo Sender');
  assert.equal(h.records[0].sender.country, 'Czech Republic'); assert.equal(h.records[0].receiver.country, 'Indonesia');
  assert.equal(h.events.length, 1); assert.deepEqual(unexpectedWrites, []); assert.deepEqual(errors, []);
  console.log('PASS Shipment saves with the uploaded photo and signed-in owner on phone/desktop; no real writes or client exceptions');

  // Historical countries are retained on edit without becoming new choices.
  h.records[0].sender.country = 'Nigeria';
  await page.goto(base + '/platform/logistics-platform/shipments/' + h.records[0].id + '/edit');
  await page.getByRole('heading', { name: 'Edit shipment', exact: true }).waitFor();
  const legacyCountry = page.locator('[name="sender.country"]');
  assert.equal(await legacyCountry.inputValue(), 'Nigeria');
  assert.equal(await legacyCountry.locator('option[value="Nigeria"]').isDisabled(), true);
  assert.equal(await legacyCountry.locator('option[value="Nigeria"]').getAttribute('hidden'), '');
  await legacyCountry.selectOption('Czech Republic');
  assert.equal(await legacyCountry.inputValue(), 'Czech Republic');
  assert.deepEqual(errors, []); assert.deepEqual(unexpectedWrites, []);
  console.log('PASS Existing shipment country is preserved on edit and can be changed to a supported country');
} catch (error) { await page.screenshot({ path: path.join(out, 'failure.png'), fullPage: true }).catch(() => {}); throw error; }
finally { await browser.close(); }
