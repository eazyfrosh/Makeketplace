import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { timingSafeEqual, randomUUID } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

function fixture() {
  const records = new Map(), profiles = new Map([
    ['profile-a', { userId: 'profile-a', ownerUserId: 'owner-a', email: 'a@example.test' }],
    ['profile-b', { userId: 'profile-b', ownerUserId: 'owner-b', email: 'b@example.test' }],
  ]);
  const auth = { owner: { uid: 'owner-a', role: 'customer' }, session: { profileId: 'profile-a', ownerUserId: 'owner-a' } };
  const clock = { now: Date.parse('2027-01-01T12:00:00Z') };
  class Clock extends Date { constructor(value) { super(value ?? clock.now); } static now() { return clock.now; } }
  function ref(path, options = {}) {
    return { path, id: path.split('/').at(-1),
      collection: key => ref(`${path}/${key}`), doc: key => ref(`${path}/${key}`),
      orderBy: (key, direction) => ref(path, { ...options, order: [key, direction] }),
      where: (key, op, value) => ref(path, { ...options, filters: [...options.filters ?? [], [key, op, value]] }),
      limit: count => ref(path, { ...options, limit: count }),
      async get() {
        if (path.split('/').length % 2 === 0) { const value = structuredClone(records.get(path)); return { exists: value !== undefined, data: () => value }; }
        let items = [...records].filter(([key]) => key.startsWith(`${path}/`) && key.split('/').length === path.split('/').length + 1);
        for (const [key, op, value] of options.filters ?? []) items = items.filter(([, data]) => op === '<' ? data[key] < value : data[key] > value);
        if (options.order) items.sort((a, b) => (a[1][options.order[0]] - b[1][options.order[0]]) * (options.order[1] === 'desc' ? -1 : 1));
        return { docs: items.slice(0, options.limit ?? Infinity).map(([key, value]) => ({ id: key.split('/').at(-1), data: () => structuredClone(value) })) };
      },
    };
  }
  let tail = Promise.resolve();
  const db = { collection: ref, runTransaction(callback) {
    const job = tail.catch(() => {}).then(async () => {
      const writes = [];
      const result = await callback({
        get(target) { assert.equal(writes.length, 0, 'Read all transaction documents before writing'); return target.get(); },
        set(target, value, options) { writes.push(() => records.set(target.path, options?.merge ? { ...records.get(target.path), ...structuredClone(value) } : structuredClone(value))); },
        create(target, value) { writes.push(() => { assert.ok(!records.has(target.path)); records.set(target.path, structuredClone(value)); }); },
      });
      writes.forEach(write => write()); return result;
    }); tail = job; return job;
  } };
  const dbState = { adminDb: db }, cache = new Map();
  function load(name) {
    if (cache.has(name)) return cache.get(name);
    const exports = {}; cache.set(name, exports);
    const source = readFileSync(new URL(`../src/lib/banking/${name}.ts`, import.meta.url), 'utf8');
    runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
      exports, Buffer, URL, Date: Clock, process: { env: { NOVABANK_SSO_SHARED_SECRET: 'fictional-test-connector' } },
      require(id) {
        if (id === 'server-only') return {};
        if (id === 'node:crypto') return { timingSafeEqual };
        if (id === 'next/server') return { NextResponse: { json: (body, init) => Response.json(body, init) } };
        if (id.endsWith('/admin-db')) return dbState;
        if (id === '@/lib/licensing/verify-auth') return { verifyCaller: async () => auth.owner };
        if (id.endsWith('/session')) return { readBankingSession: async () => auth.session };
        if (id.endsWith('/store')) return { getBankingProfile: async id => profiles.get(id) ?? null };
        if (id.endsWith('/verify-auth')) return load('verify-auth');
        if (id.startsWith('./demo-support-')) return load(id.slice(2));
        throw new Error(id);
      },
    }); return exports;
  }
  const { handleDemoSupport } = load('demo-support-route');
  const get = (query = '', visitor = false, profile = 'profile-a', extra = {}) => handleDemoSupport(new Request(`https://example.test/api/banking/demo-support${query}`, { headers: { ...(visitor ? { 'x-sso-secret': 'fictional-test-connector', 'x-demo-profile': profile } : {}), ...extra } }), visitor);
  const post = (body, visitor = false, profile = 'profile-a', headers = {}) => handleDemoSupport(new Request('https://example.test/api/banking/demo-support', { method: 'POST', headers: { ...(visitor ? { 'x-sso-secret': 'fictional-test-connector', 'x-demo-profile': profile } : {}), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }), visitor);
  return { get, post, auth, records, profiles, clock, dbState, load };
}
const send = text => ({ action: 'send', id: randomUUID(), text });

test('owner sign-in and active profile ownership are mandatory, including for admins', async () => {
  const app = fixture(); app.auth.owner = null;
  assert.equal((await app.get()).status, 401); assert.equal((await app.post(send('Hello'))).status, 401);
  app.auth.owner = { uid: 'owner-a', role: 'admin' }; app.auth.session.profileId = 'profile-b';
  assert.equal((await app.get()).status, 401);
  app.auth.session = null; assert.equal((await app.get()).status, 401); assert.equal(app.records.size, 0);
});
test('connector authentication is required and private responses are never cached', async () => {
  const app = fixture();
  assert.equal((await app.get('', true, 'profile-a', { 'x-sso-secret': 'wrong' })).status, 401);
  assert.equal((await app.get('', true, '../profile-b')).status, 400);
  assert.equal((await app.get('', true, 'missing')).status, 404);
  assert.equal((await app.get()).headers.get('cache-control'), 'private, no-store');
});
test('participants and owners exchange messages; profile and sender claims cannot escape the active profile', async () => {
  const app = fixture();
  await app.post({ ...send('How do I use the demo?'), profileId: 'profile-b', sender: 'support' }, true);
  let snapshot = await (await app.get('?profileId=profile-b')).json();
  assert.equal(snapshot.profileId, 'profile-a'); assert.equal(snapshot.unread, true); assert.equal(snapshot.messages[0].sender, 'customer');
  await app.post({ action: 'read', through: 1 });
  assert.equal((await (await app.get('?summary=1')).json()).unread, false);
  await app.post({ ...send('Happy to help with the demo.'), sender: 'customer', profileId: 'profile-b' });
  snapshot = await (await app.get('', true)).json();
  assert.equal(snapshot.unread, true); assert.equal(snapshot.messages[1].sender, 'support');
  app.auth.owner = { uid: 'owner-b', role: 'customer' }; app.auth.session = { profileId: 'profile-b', ownerUserId: 'owner-b' };
  assert.equal((await (await app.get('?profileId=profile-a')).json()).messages.length, 0);
  assert.ok(![...app.records.keys()].some(key => key.startsWith('bankingDemoConversations/profile-b')));
});
test('concurrent retries create exactly one message; reused IDs cannot overwrite another sender or text', async () => {
  const app = fixture(), message = send('One request');
  const responses = await Promise.all([app.post(message, true), app.post(message, true)]);
  assert.deepEqual(responses.map(response => response.status), [200, 200]);
  assert.equal((await (await app.get()).json()).messages.length, 1);
  assert.equal((await app.post({ ...message, text: 'Changed' }, true)).status, 409);
  assert.equal((await app.post(message)).status, 409);
  assert.equal(app.records.get('bankingDemoConversations/profile-a').sequence, 1);
});
test('read acknowledgements are monotonic, bounded, and cannot mark future messages as read', async () => {
  const app = fixture(); await app.post(send('First'), true);
  await app.post({ action: 'read', through: 999999 });
  app.clock.now += 1600; await app.post(send('Second'), true);
  assert.equal((await (await app.get()).json()).unread, true);
  await app.post({ action: 'read', through: 2 }); await app.post({ action: 'read', through: 0 });
  assert.equal((await (await app.get()).json()).unread, false);
  assert.equal(app.records.get('bankingDemoConversations/profile-a').supportReadThrough, 2);
});
test('message rate and daily limits are transactional; duplicate retries still succeed', async () => {
  const app = fixture(), first = send('First'); await app.post(first, true);
  assert.equal((await app.post(send('Too fast'), true)).status, 429);
  assert.equal((await app.post(first, true)).status, 200);
  app.clock.now += 1600; assert.equal((await app.post(send('Allowed'), true)).status, 200);
  app.clock.now += 1600; app.records.get('bankingDemoConversations/profile-a').customerDailyCount = 200;
  assert.equal((await app.post(send('Daily limit'), true)).status, 429);
  assert.equal(app.records.get('bankingDemoConversations/profile-a').sequence, 2);
});
test('history pagination and incremental polling do not omit messages or expose internal fields', async () => {
  const app = fixture();
  app.records.set('bankingDemoConversations/profile-a', { ownerUserId: 'owner-a', sequence: 120, lastCustomerSequence: 120 });
  for (let sequence = 1; sequence <= 120; sequence++) app.records.set(`bankingDemoConversations/profile-a/messages/${sequence}`, { sequence, text: `Message ${sequence}`, sender: 'customer', createdAt: new Date(app.clock.now).toISOString(), privateValue: 'must not leave server' });
  let result = await (await app.get()).json();
  assert.equal(result.messages[0].sequence, 71); assert.equal(result.messages.at(-1).sequence, 120); assert.equal(result.hasOlder, true);
  assert.equal(result.messages[0].privateValue, undefined);
  result = await (await app.get('?before=71')).json(); assert.equal(result.messages[0].sequence, 21); assert.equal(result.messages.at(-1).sequence, 70);
  result = await (await app.get('?after=117')).json(); assert.deepEqual(result.messages.map(item => item.sequence), [118, 119, 120]);
  assert.equal((await (await app.get('?summary=1')).json()).messages.length, 0);
  assert.equal((await app.get('?before=1&after=2')).status, 400); assert.equal((await app.get('?before=-1')).status, 400);
});
test('malformed and oversized bodies fail without writes; unavailable storage never reports success', async () => {
  const app = fixture();
  for (const body of ['{', null, {}, { action: 'read', through: -1 }, send(' '), send('a'.repeat(2001))]) assert.equal((await app.post(body)).status, 400);
  assert.equal((await app.post('x'.repeat(12001))).status, 413);
  assert.equal((await app.post(send('Okay'), false, 'profile-a', { 'content-length': '13000' })).status, 413);
  assert.equal(app.records.size, 0);
  app.dbState.adminDb = null; assert.equal((await app.get()).status, 503); assert.equal((await app.post(send('Never accepted'))).status, 503);
});
test('a stored owner mismatch fails closed and deleted profiles cannot access old conversations', async () => {
  const app = fixture(); await app.post(send('Private'), true);
  app.records.get('bankingDemoConversations/profile-a').ownerUserId = 'owner-b';
  assert.equal((await app.get()).status, 403); assert.equal((await app.post(send('No'), true)).status, 403);
  app.profiles.delete('profile-a'); assert.equal((await app.get('', true)).status, 404);
});

test('only the profile owner can signal presence and it expires without inbox activity', async () => {
  const app = fixture();
  const active = async (profile = 'profile-a') => (await (await app.get('', true, profile)).json()).supportActive;
  assert.equal((await app.post({ action: 'presence' }, true)).status, 403);
  assert.equal(await active(), false);
  assert.equal((await app.post({ action: 'presence' })).status, 200);
  assert.equal(await active(), true);
  assert.equal(await active('profile-b'), false);
  app.clock.now += 45001;
  assert.equal(await active(), false);
});
