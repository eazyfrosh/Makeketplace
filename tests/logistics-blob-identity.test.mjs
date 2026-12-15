import assert from 'node:assert/strict';
import test from 'node:test';
import { put } from '@vercel/blob';
import { MockAgent, getGlobalDispatcher, setGlobalDispatcher } from 'undici';
import { createLogisticsHarness } from './helpers/logistics-fixture.mjs';

test('actual Blob SDK uploads with request-context identity and no token environment variable', async () => {
  const contextKey = Symbol.for('@vercel/request-context');
  const previousContext = globalThis[contextKey];
  const envKeys = ['BLOB_STORE_ID', 'BLOB_READ_WRITE_TOKEN', 'VERCEL_OIDC_TOKEN', 'VERCEL_BLOB_API_URL', 'NEXT_PUBLIC_VERCEL_BLOB_API_URL'];
  const previousEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
  const previousDispatcher = getGlobalDispatcher();
  const agent = new MockAgent(); agent.disableNetConnect(); setGlobalDispatcher(agent);
  const token = ['eyJhbGciOiJub25lIn0', Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url'), 'fictional-signature'].join('.');
  const pool = agent.get('https://blob-fixture.example.test');
  const url = 'https://fixture.public.blob.vercel-storage.com/package.png';
  try {
    for (const key of envKeys) delete process.env[key];
    process.env.BLOB_STORE_ID = 'store_fixture';
    process.env.VERCEL_BLOB_API_URL = 'https://blob-fixture.example.test';
    globalThis[contextKey] = { get: () => ({ headers: { 'x-vercel-oidc-token': token } }) };
    const match = { method: 'PUT', path: /^\/\?pathname=logistics%2Fmember-1%2Fshipment-content%2F/, headers: { authorization: `Bearer ${token}`, 'x-vercel-blob-store-id': 'fixture' } };
    pool.intercept(match).reply(200, { url, downloadUrl: url, pathname: 'package.png', contentType: 'image/png', contentDisposition: 'inline' });
    const h = createLogisticsHarness({ storageConfigured: false, oidcStoreConfigured: true, oidcIdentityConfigured: false, blobPut: put });
    const request = () => {
      const form = new FormData(); form.set('file', new File(['fictional-image'], 'package.png', { type: 'image/png' }));
      return new Request('https://eazytool.test/api/logistics/content-image', { method: 'POST', body: form });
    };
    const response = await h.uploadRoute.POST(request());
    assert.equal(response.status, 200); assert.deepEqual(await response.json(), { url });
    assert.deepEqual(h.diagnostics, []);

    // Store-side authorization still applies; failed authorization creates no success URL.
    pool.intercept(match).reply(403, { error: { code: 'forbidden', message: 'private-provider-diagnostic' } });
    const denied = await h.uploadRoute.POST(request());
    assert.equal(denied.status, 503);
    assert.equal((await denied.json()).code, 'PACKAGE_IMAGE_STORAGE_UNAVAILABLE');
    const diagnostics = JSON.stringify(h.diagnostics);
    assert.ok(!diagnostics.includes(token)); assert.ok(!diagnostics.includes('private-provider-diagnostic'));
    agent.assertNoPendingInterceptors();
  } finally {
    if (previousContext === undefined) delete globalThis[contextKey]; else globalThis[contextKey] = previousContext;
    for (const key of envKeys) { if (previousEnv[key] === undefined) delete process.env[key]; else process.env[key] = previousEnv[key]; }
    setGlobalDispatcher(previousDispatcher); await agent.close();
  }
});
