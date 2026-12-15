import assert from 'node:assert/strict';
import test from 'node:test';
import { createLogisticsHarness, shipmentInput } from './helpers/logistics-fixture.mjs';

const picture = () => new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64')], 'package.png', { type: 'image/png' });
function uploadRequest(file = picture()) { const form = new FormData(); form.set('file', file); return new Request('https://eazytool.test/api/logistics/content-image', { method: 'POST', body: form }); }
function createRequest(values = shipmentInput()) { return new Request('https://eazytool.test/api/logistics/shipments', { method: 'POST', body: JSON.stringify(values) }); }

for (const billingCycle of ['monthly', 'six_months', 'yearly']) test(`${billingCycle} subscriber without a legacy license can upload and create a shipment`, async () => {
  const h = createLogisticsHarness(); h.state.subscription.billingCycle = billingCycle;
  const image = await h.uploadRoute.POST(uploadRequest()); assert.equal(image.status, 200);
  const { url } = await image.json();
  const response = await h.shipmentRoute.POST(createRequest({ ...shipmentInput(), contentImageUrl: url, userId: 'other-user' }));
  assert.equal(response.status, 201);
  assert.equal(h.records.length, 1); assert.equal(h.events.length, 1);
  assert.equal(h.records[0].userId, 'member-1'); assert.equal(h.records[0].package.contentImageUrl, url);
  assert.match(h.uploads[0].pathname, /^logistics\/member-1\/shipment-content\//);
  assert.equal(h.uploads[0].options.access, 'public'); assert.ok(h.uploads[0].options.abortSignal);
});

test('admin and unexpired complimentary/legacy license access work without a subscription', async () => {
  for (const options of [{ caller: { uid: 'admin-1', role: 'admin' }, subscription: null, lookupFailure: true },
    { subscription: null, license: { id: 'gift-license', status: 'active', expiresAt: '2099-01-01' } },
    { subscription: null, license: { id: 'lifetime-license', status: 'active', expiresAt: null } }]) {
    const h = createLogisticsHarness(options);
    assert.equal((await h.uploadRoute.POST(uploadRequest())).status, 200);
    assert.equal((await h.shipmentRoute.POST(createRequest())).status, 201);
  }
});

test('unpaid, expired, revoked and excluded-tool users cannot upload or create shipments', async () => {
  for (const options of [{ subscription: null }, { subscription: { status: 'active', expiresAt: '2000-01-01' } },
    { subscription: { status: 'past_due', expiresAt: '2099-01-01' } }, { subscription: null, license: { status: 'revoked' } },
    { subscription: null, license: { status: 'active', expiresAt: '2000-01-01' } },
    { subscription: null, license: { status: 'active', expiresAt: 'invalid' } },
    { plan: { includedTools: ['email-designer'] } }]) {
    const h = createLogisticsHarness(options);
    for (const response of [await h.uploadRoute.POST(uploadRequest()), await h.shipmentRoute.POST(createRequest())]) {
      assert.equal(response.status, 403); assert.equal((await response.json()).code, 'LOGISTICS_ACCESS_REQUIRED');
    }
    assert.equal(h.uploads.length, 0); assert.equal(h.records.length, 0);
  }
});

test('non-renewing subscriptions retain paid access until their expiry', async () => {
  const h = createLogisticsHarness(); h.state.subscription.status = 'non_renewing';
  assert.equal((await h.shipmentRoute.POST(createRequest())).status, 201);
});

test('anonymous requests and entitlement lookup failures perform no writes', async () => {
  for (const [options, status] of [[{ authenticated: false }, 401], [{ lookupFailure: true }, 503]]) {
    const h = createLogisticsHarness(options);
    for (const response of [await h.uploadRoute.POST(uploadRequest()), await h.shipmentRoute.POST(createRequest())]) {
      assert.equal(response.status, status); assert.ok(!(await response.text()).includes('private-backend-diagnostic'));
    }
    assert.equal(h.uploads.length, 0); assert.equal(h.records.length, 0);
  }
});

test('storage misconfiguration is explicit and never leaks credentials or blocks image-free creation', async () => {
  const h = createLogisticsHarness({ storageConfigured: false });
  const missing = await h.uploadRoute.POST(uploadRequest());
  assert.equal(missing.status, 503); assert.equal((await missing.json()).code, 'PACKAGE_IMAGE_STORAGE_UNAVAILABLE');
  h.state.storageConfigured = true;
  for (const error of [new h.BlobAccessError('secret-token'), new h.BlobStoreNotFoundError('secret-token'), new Error('secret-token')]) {
    h.state.uploadFailure = error;
    const response = await h.uploadRoute.POST(uploadRequest()); assert.equal(response.status, 503);
    assert.ok(!(await response.text()).includes('secret-token')); assert.ok(!JSON.stringify(h.diagnostics).includes('secret-token'));
  }
  assert.equal((await h.shipmentRoute.POST(createRequest())).status, 201);
});

test('managed Blob identity works without a legacy token and is left to the SDK', async () => {
  const h = createLogisticsHarness({ storageConfigured: false, oidcStoreConfigured: true, oidcIdentityConfigured: true });
  const response = await h.uploadRoute.POST(uploadRequest());
  assert.equal(response.status, 200); assert.equal(h.uploads.length, 1);
  assert.equal(h.uploads[0].options.token, undefined);
  assert.equal(h.uploads[0].options.oidcToken, undefined);
  assert.ok(!(await response.text()).includes('fictional-managed-identity'));
  assert.ok(!JSON.stringify(h.diagnostics).includes('fictional-managed-identity'));
  for (const options of [{ oidcStoreConfigured: true }, { oidcIdentityConfigured: true }]) {
    const incomplete = createLogisticsHarness({ storageConfigured: false, ...options });
    // A configured store reaches the SDK, which must still reject missing identity.
    incomplete.state.uploadFailure = new incomplete.BlobError('No blob credentials found.');
    assert.equal((await incomplete.uploadRoute.POST(uploadRequest())).status, 503);
    assert.equal(incomplete.uploads.length, 0);
    assert.ok(!JSON.stringify(incomplete.diagnostics).includes('No blob credentials found.'));
  }
});

test('upload validates supported types, missing files and safe function payload size before storing', async () => {
  const h = createLogisticsHarness();
  const noFile = new Request('https://eazytool.test/upload', { method: 'POST', body: new FormData() });
  assert.equal((await h.uploadRoute.POST(noFile)).status, 400);
  assert.equal((await h.uploadRoute.POST(uploadRequest(new File(['<svg/>'], 'bad.svg', { type: 'image/svg+xml' })))).status, 415);
  assert.equal((await h.uploadRoute.POST(uploadRequest(new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' })))).status, 413);
  assert.equal(h.uploads.length, 0);
  assert.equal((await h.shipmentRoute.POST(createRequest({ ...shipmentInput(), contentImageUrl: 'https://other.example/image.png' }))).status, 400);
  assert.equal(h.records.length, 0);
});
