import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';
import { loadBanking } from './helpers/banking-funds-fixture.mjs';

function fixture(durable) {
  const current = { id: 'account-a', userId: 'profile-a', status: 'active', balance: 100, currency: 'USD' };
  const records = new Map([['bankingAccounts/account-a', current]]);
  let tail = Promise.resolve();
  const db = { collection: name => ({ doc: id => `${name}/${id}` }), runTransaction(fn) {
    const job = tail.catch(() => {}).then(async () => {
      const writes = [];
      const result = await fn({ get: async key => ({ data: () => structuredClone(records.get(key)) }), update: (key, value) => writes.push([key, { ...records.get(key), ...value }]), create: (key, value) => { assert.equal(records.has(key), false); writes.push([key, value]); } });
      for (const [key, value] of writes) records.set(key, structuredClone(value));
      return result;
    }); tail = job; return job;
  } };
  class TransactionEditError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
  const globals = { __nexovaBankingDemoStore: { accounts: new Map([['account-a', current]]), transactions: new Map(), cards: new Map(), profiles: new Map(), rateLimits: new Map() } };
  const store = loadBanking('src/lib/banking/store.ts', { crypto, '@/lib/licensing/admin-db': { adminDb: durable ? db : null }, '@/lib/banking/transaction-edit': { TransactionEditError }, '@/lib/banking/identity': {}, '@/lib/banking/novabank-ledger': {} }, { global: globals });
  const account = () => durable ? records.get('bankingAccounts/account-a') : globals.__nexovaBankingDemoStore.accounts.get('account-a');
  return { store, records, account, TransactionEditError };
}

for (const durable of [false, true]) test(`${durable ? 'Firestore' : 'Memory'}: freeze is atomic, retains balances and prevents a stale debit from reopening the account`, async () => {
  const f = fixture(durable);
  const frozen = await f.store.setBankingAccountStatus('profile-a', 'account-a', 'frozen');
  assert.equal(frozen.status, 'frozen'); assert.equal(f.account().balance, 100);
  const tx = { id: 'tx-a', accountId: 'account-a', userId: 'profile-a', direction: 'debit', amount: 10, fee: 1 };
  await assert.rejects(f.store.commitOutgoingBankingTransfer(tx), /frozen/);
  assert.equal(f.account().balance, 100);
  await assert.rejects(f.store.setBankingAccountStatus('foreign-profile', 'account-a', 'active'), /not found/i);
  const active = await f.store.setBankingAccountStatus('profile-a', 'account-a', 'active');
  assert.ok(active.statusRevision > frozen.statusRevision);
  await f.store.commitOutgoingBankingTransfer(tx);
  assert.equal(f.account().balance, 89); assert.equal(f.account().status, 'active');
  await f.store.setBankingAccountStatus('profile-a', 'account-a', 'closed', true);
  await assert.rejects(f.store.setBankingAccountStatus('profile-a', 'account-a', 'active'), /closed/);
});

test('self-service and admin routes preserve identity checks and report connector failures truthfully', async () => {
  for (const admin of [false, true]) {
    const f = fixture(true); let caller = true, session = true, syncOK = false;
    const route = loadBanking(admin ? 'src/app/api/banking/admin/users/[uid]/account/route.ts' : 'src/app/api/banking/account/status/route.ts', {
      'next/server': { NextResponse: Response }, '@/lib/banking/transaction-edit': { TransactionEditError: f.TransactionEditError },
      '@/lib/banking/verify-auth': { verifyCaller: async () => caller ? { uid: 'profile-a' } : null },
      '@/lib/licensing/verify-auth': { verifyAdminCaller: async () => caller ? { uid: 'admin' } : null },
      '@/lib/banking/session': { verifyBankingSession: async () => session },
      '@/lib/banking/store': { ...f.store, getAccountForUser: async uid => uid === 'profile-a' ? f.account() : null },
      '@/lib/banking/novabank-sync': { syncAccountStatusToNovaBank: async uid => { assert.equal(uid, 'profile-a'); assert.equal(f.account().status, 'frozen'); return { novaBankSynced: syncOK, syncWarning: syncOK ? null : 'Synchronization pending.' }; } },
    });
    const send = (status = 'frozen') => route.PATCH(new Request('https://example.test/api', { method: 'PATCH', body: JSON.stringify({ status, uid: 'foreign-profile' }) }), { params: Promise.resolve({ uid: 'profile-a' }) });
    caller = false; assert.equal((await send()).status, admin ? 403 : 401); caller = true;
    if (!admin) { session = false; assert.equal((await send()).status, 401); session = true; }
    const response = await send(), body = await response.json();
    assert.equal(response.status, 200); assert.equal(body.status, 'frozen'); assert.equal(body.novaBankSynced, false); assert.match(body.syncWarning, /pending/);
    syncOK = true; assert.equal((await (await send()).json()).novaBankSynced, true);
    assert.equal((await send('invalid')).status, 400);
  }
});

test('connector requires a matching freeze acknowledgement and repairs legacy frozen accounts on refresh', async () => {
  const f = fixture(true); let acknowledge = true, calls = 0;
  const account = f.account(); account.status = 'frozen';
  const imports = [];
  const service = loadBanking('src/lib/banking/novabank-sync.ts', {
    '@/lib/banking/store': {
      getBankingProfile: async () => ({ userId: 'profile-a', email: 'demo@example.test', firstName: 'Demo', lastName: 'User' }),
      repairStarterBankingData: async () => {}, getAccountForUser: async () => account, getAccountsForUser: async () => [account],
      getTransactionsForUser: async () => [], getDeletedTransactionsForUser: async () => [], importNovaBankLedger: async (...args) => imports.push(args),
    }, '@/lib/banking/profile-photo': { parseProfilePhoto: () => undefined },
  }, { process: { env: { NOVABANK_SSO_SHARED_SECRET: 'test-only-secret' } }, AbortSignal,
    fetch: async (url, options) => {
      calls++; assert.equal(url, 'https://novabankofficial.app/api/sso/provision');
      const payload = JSON.parse(options.body);
      assert.equal(payload.accountStatus.status, account.status); assert.equal(payload.accountStatus.revision, account.statusRevision ?? 0);
      return Response.json({ token: 'test-only-token', ledgerSyncVersion: 2, nativeLedger: { userId: 'nova-owner', accountId: 'current', currency: 'USD', transactions: [] }, ...(acknowledge ? { accountStatus: payload.accountStatus } : {}) });
    },
  });
  assert.equal((await service.syncUserToNovaBank('profile-a')).ok, true); assert.equal(imports.length, 1);
  acknowledge = false; assert.equal((await service.syncAccountStatusToNovaBank('profile-a')).novaBankSynced, false); assert.equal(imports.length, 1);
  acknowledge = true; account.status = 'active'; account.statusRevision = 2;
  assert.equal((await service.syncUserToNovaBank('profile-a')).ok, true); assert.equal(calls, 3);
});
