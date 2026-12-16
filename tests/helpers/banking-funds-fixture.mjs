import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
const requireNode = createRequire(import.meta.url);
export function loadBanking(file, dependencies = {}, globals = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL('../../' + file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, Date, Request, Response, console: { error() {} }, require: name => name === 'server-only' ? {} : name.startsWith('node:') ? requireNode(name) : dependencies[name], ...globals });
  return exports;
}
export function fundsFixture({ durable = false } = {}) {
  const records = new Map(); let queue = Promise.resolve();
  const state = { caller: { uid: 'profile-a' }, session: true, syncThrows: false, synced: true, rejectCommit: false };
  const list = uid => [...records].filter(([key, value]) => key.startsWith('bankingAccounts/') && value.userId === uid).map(([, value]) => structuredClone(value));
  const db = { collection: name => ({ doc: id => `${name}/${id}`, where: (_field, _operator, uid) => ({ name, uid }) }), runTransaction(fn) {
    const job = queue.catch(() => {}).then(async () => {
      const writes = new Map();
      const result = await fn({ get: async query => ({ docs: list(query.uid).map(value => ({ data: () => value })) }), set: (ref, value) => writes.set(ref, structuredClone(value)) });
      if (state.rejectCommit) throw new Error('private storage error');
      for (const [key, value] of writes) records.set(key, value);
      return result;
    }); queue = job; return job;
  } };
  const store = { getAccountsForUser: async uid => list(uid), createAccount: async account => records.set('bankingAccounts/' + account.id, structuredClone(account)), createTransaction: async tx => records.set('bankingTransactions/' + tx.id, structuredClone(tx)) };
  const funds = loadBanking('src/lib/banking/funds.ts', { '@/lib/licensing/admin-db': { adminDb: durable ? db : null }, './store': store, './format': { generateReference: () => 'TEST-REF' } });
  const syncCalls = [];
  const route = loadBanking('src/app/api/banking/account/adjust-balance/route.ts', {
    'next/server': { NextResponse: Response }, '@/lib/banking/verify-auth': { verifyCaller: async () => state.caller }, '@/lib/banking/session': { verifyBankingSession: async () => state.session }, '@/lib/banking/funds': funds,
    '@/lib/banking/novabank-sync': { syncUserToNovaBank: async uid => { syncCalls.push({ uid, ledger: [...records.keys()].filter(key => key.startsWith('bankingTransactions/')).length }); if (state.syncThrows) throw new Error('private sync error'); return { ok: state.synced, error: state.synced ? null : 'Synchronization pending.' }; } },
  });
  function addAccount(account) { const record = { userId: 'profile-a', type: 'current', name: 'Current Account', isPrimary: true, status: 'active', currency: 'USD', balance: 100, accountNumber: '1234567890', createdAt: '2026-12-01T00:00:00Z', ...account }; records.set('bankingAccounts/' + record.id, record); return record; }
  addAccount({ id: 'current-a' }); addAccount({ id: 'foreign', userId: 'profile-b', balance: 500 });
  return { records, state, funds, route, syncCalls, addAccount };
}
