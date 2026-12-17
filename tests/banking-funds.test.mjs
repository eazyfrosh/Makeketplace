import assert from 'node:assert/strict';
import test from 'node:test';
import { fundsFixture, loadBanking } from './helpers/banking-funds-fixture.mjs';
const input = extra => ({ direction: 'credit', amount: 50, description: 'Fictional demo funds', ...extra });
const request = body => new Request('http://eazytool.test/api/banking/account/adjust-balance', { method: 'POST', body: JSON.stringify(body) });

test('the primary-account lookup remains Current even when Savings is returned first', async () => {
  const store = loadBanking('src/lib/banking/store.ts', { '@/lib/licensing/admin-db': { adminDb: null }, '@/lib/banking/identity': {}, '@/lib/banking/transaction-edit': {}, '@/lib/banking/novabank-ledger': {} }, { global: {} });
  await store.createAccount({ id: 'savings', userId: 'owner', type: 'savings', balance: 50, isPrimary: false });
  await store.createAccount({ id: 'current', userId: 'owner', type: 'current', balance: 100, isPrimary: true });
  assert.equal((await store.getAccountForUser('owner')).id, 'current');
});

for (const durable of [false, true]) {
  test(`${durable ? 'Firestore' : 'local'}: adjustments isolate current, savings and fixed balances and retain their receipts`, async () => {
    const h = fundsFixture({ durable });
    for (const type of ['savings', 'fixed_deposit']) {
      const result = await h.funds.adjustDemoFunds('profile-a', h.funds.parseFundsInput(input({ accountType: type })));
      assert.equal(result.account.type, type); assert.equal(result.account.balance, 50); assert.equal(result.account.isPrimary, false);
      const removed = await h.funds.adjustDemoFunds('profile-a', h.funds.parseFundsInput(input({ accountId: result.account.id, direction: 'debit', amount: 12.34 })));
      assert.equal(removed.account.balance, 37.66); assert.equal(removed.transaction.accountId, result.account.id);
    }
    assert.equal(h.records.get('bankingAccounts/current-a').balance, 100); assert.equal(h.records.get('bankingAccounts/foreign').balance, 500);
    assert.equal([...h.records.keys()].filter(key => key.startsWith('bankingTransactions/')).length, 4);
    const defaultAccount = await h.funds.adjustDemoFunds('profile-a', h.funds.parseFundsInput(input()));
    assert.equal(defaultAccount.account.id, 'current-a');
  });
  test(`${durable ? 'Firestore' : 'local'}: concurrent funds changes do not overwrite balances or create duplicate savings accounts`, async () => {
    const h = fundsFixture({ durable });
    await Promise.all(Array.from({ length: 8 }, () => h.funds.adjustDemoFunds('profile-a', h.funds.parseFundsInput(input({ accountType: 'savings', amount: 1 })))));
    const savings = [...h.records.values()].filter(record => record.type === 'savings'); assert.equal(savings.length, 1); assert.equal(savings[0].balance, 8);
    await Promise.allSettled(Array.from({ length: 3 }, () => h.funds.adjustDemoFunds('profile-a', h.funds.parseFundsInput(input({ accountId: savings[0].id, amount: 5, direction: 'debit' })))));
    assert.equal(h.records.get('bankingAccounts/' + savings[0].id).balance, 3);
  });
}
test('foreign, frozen, closed, missing accounts and insufficient funds cannot mutate balances or create records', async () => {
  const h = fundsFixture({ durable: true });
  h.addAccount({ id: 'frozen', isPrimary: false, status: 'frozen' }); h.addAccount({ id: 'closed', isPrimary: false, status: 'closed' });
  const before = JSON.stringify([...h.records]);
  for (const extra of [{ accountId: 'foreign' }, { accountId: 'missing' }, { accountId: 'frozen' }, { accountId: 'closed' }, { accountType: 'savings', direction: 'debit' }]) await assert.rejects(h.funds.adjustDemoFunds('profile-a', h.funds.parseFundsInput(input(extra))));
  assert.equal(JSON.stringify([...h.records]), before);
});
test('validation rejects malformed money and selections before writes; submitted owner IDs are ignored', async () => {
  const h = fundsFixture();
  for (const amount of [NaN, Infinity, -1, 0, 1.001, '10', 1e20]) assert.throws(() => h.funds.parseFundsInput(input({ amount })));
  for (const extra of [{ description: 123 }, { description: ' ' }, { accountId: '../foreign' }, { accountType: 'wallet' }, { accountId: 'current-a', accountType: 'savings' }]) assert.throws(() => h.funds.parseFundsInput(input(extra)));
  const response = await h.route.POST(request(input({ userId: 'profile-b', accountId: 'current-a' })));
  assert.equal(response.status, 200); assert.equal((await response.json()).transaction.userId, 'profile-a');
  assert.equal(h.records.get('bankingAccounts/foreign').balance, 500);
});
test('auth and durable commit failures never report success; sync failures retain the committed change', async () => {
  const h = fundsFixture({ durable: true });
  h.state.caller = null; assert.equal((await h.route.POST(request(input()))).status, 401);
  h.state.caller = { uid: 'profile-a' }; h.state.session = false; assert.equal((await h.route.POST(request(input()))).status, 401);
  h.state.session = true; h.state.rejectCommit = true; const failed = await h.route.POST(request(input()));
  assert.equal(failed.status, 500); assert.ok(!(await failed.text()).includes('private')); assert.equal(h.records.get('bankingAccounts/current-a').balance, 100); assert.equal(h.syncCalls.length, 0);
  h.state.rejectCommit = false; h.state.syncThrows = true;
  const saved = await h.route.POST(request(input({ accountType: 'fixed_deposit' })));
  assert.equal(saved.status, 200); const data = await saved.json(); assert.equal(data.novaBankSynced, false); assert.equal(data.balance, 50); assert.ok(data.syncWarning);
  assert.equal(h.syncCalls[0].ledger, 1);
});
test('connector separates account payloads, acknowledges the mapping and never flattens secondary receipts into current', async () => {
  const h = fundsFixture(); const calls = [], imports = [];
  const secondary = h.addAccount({ id: 'savings-a', type: 'savings', isPrimary: false, name: 'Savings Account', balance: 50 });
  let acknowledge = true;
  const sync = loadBanking('src/lib/banking/novabank-sync.ts', {
    '@/lib/banking/profile-photo': { parseProfilePhoto: value => value },
    '@/lib/banking/store': { getBankingProfile: async () => ({ userId: 'profile-a', ownerUserId: 'owner', email: 'demo@example.test', firstName: 'Demo', lastName: 'Member' }), repairStarterBankingData: async () => {}, getAccountForUser: async () => h.records.get('bankingAccounts/current-a'), getAccountsForUser: async () => [h.records.get('bankingAccounts/current-a'), secondary], getDeletedTransactionsForUser: async () => [], getTransactionsForUser: async () => [{ id: 'savings-receipt', accountId: secondary.id, amount: 50, direction: 'credit', type: 'demo_adjustment', currency: 'USD' }], importNovaBankLedger: async (...args) => imports.push(args), saveBankingProfilePhoto: async () => {} },
  }, { AbortSignal, process: { env: { NOVABANK_SSO_SHARED_SECRET: 'fictional-secret' } }, fetch: async (_url, options) => {
    const body = JSON.parse(options.body); calls.push(body);
    return Response.json({ token: 'fictional-token', ledgerSyncVersion: acknowledge ? body.ledgerSyncVersion : 2, linkedAccountId: body.ledgerAccount?.id, nativeLedger: { userId: 'eazytool_profile-a', accountId: body.ledgerAccount ? 'nova-savings' : 'nova-current', currency: 'USD', transactions: [] } });
  } });
  assert.equal((await sync.syncUserToNovaBank('profile-a')).ok, true);
  assert.equal(calls[0].transactions.length, 0); assert.equal(calls[0].ledgerSyncVersion, 2);
  assert.equal(calls[1].ledgerAccount.id, secondary.id); assert.equal(calls[1].ledgerSyncVersion, 3); assert.equal(calls[1].transactions[0].id, 'savings-receipt');
  assert.equal(imports[1][1], secondary.id);
  acknowledge = false; assert.equal((await sync.syncUserToNovaBank('profile-a')).ok, false);
  assert.equal(imports.length, 3, 'An unacknowledged secondary ledger is not imported into any balance');
});
