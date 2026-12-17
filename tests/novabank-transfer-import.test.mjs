import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
const requireNode = createRequire(import.meta.url);
function load(file, dependencies = {}, extra = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, Date, global: {}, require: name => name === "server-only" ? {} : name.startsWith("node:") ? requireNode(name) : dependencies[name], ...extra });
  return exports;
}
const edit = load("../src/lib/banking/transaction-edit.ts");
const ledger = load("../src/lib/banking/novabank-ledger.ts", { "./transaction-edit": edit });
const transfer = { id: "nova-transfer", type: "transfer_bank", direction: "debit", amount: 100, fee: 5, currency: "USD", status: "pending", reference: "DEMO-TRANSFER", description: "Transfer to Demo Recipient", counterparty: "Demo Recipient", createdAt: "2026-12-06T11:00:00.000Z" };
const snapshot = (transactions = [transfer]) => ({ userId: "nova-owner", accountId: "nova-current", currency: "USD", transactions });
function storeFor(adminDb = null) { return load("../src/lib/banking/store.ts", { "@/lib/licensing/admin-db": { adminDb, isAdminDbConfigured: Boolean(adminDb) }, "@/lib/banking/identity": {}, "@/lib/banking/transaction-edit": edit, "@/lib/banking/novabank-ledger": ledger }); }
async function fixture() { const store = storeFor(); await store.createAccount({ id: "local-current", userId: "owner", balance: 1000, currency: "USD" }); return store; }

test("deleted native receipts cannot return or reapply their balance effect during a stale import", async () => {
  const store = await fixture();
  await store.importNovaBankLedger("owner", "local-current", snapshot());
  const tx = (await store.getTransactionsForUser("owner"))[0];
  await store.deleteTransactionForUser("owner", tx.id);
  assert.equal(await store.importNovaBankLedger("owner", "local-current", snapshot()), 0);
  assert.equal((await store.getTransactionsForUser("owner")).length, 0);
  assert.equal((await store.getAccountById("local-current")).balance, 895);
});

test("connector requires explicit deletion acknowledgement before importing any returned ledger", async () => {
  const store = await fixture();
  await store.importNovaBankLedger("owner", "local-current", snapshot());
  const tx = (await store.getTransactionsForUser("owner"))[0];
  await store.deleteTransactionForUser("owner", tx.id);
  let acknowledged = false;
  const service = load("../src/lib/banking/novabank-sync.ts", { "@/lib/banking/profile-photo": { parseProfilePhoto: value => value }, "@/lib/banking/store": { ...store, getBankingProfile: async () => ({ email: "demo@example.test", firstName: "Demo" }), repairStarterBankingData: async () => {} } }, {
    process: { env: { NOVABANK_SSO_SHARED_SECRET: "test-secret" } }, AbortSignal, console: { error() {} }, fetch: async (_url, init) => {
      const body = JSON.parse(init.body);
      assert.equal(body.deletedTransactions[0].novaBankTransactionId, transfer.id);
      assert.equal(body.transactions.length, 0);
      return { ok: true, json: async () => ({ token: "test", ledgerSyncVersion: 2, nativeLedger: snapshot([]), ...(acknowledged ? { deletedTransactionIds: [tx.id] } : {}) }) };
    },
  });
  assert.equal((await service.syncUserToNovaBank("owner")).ok, false);
  acknowledged = true;
  assert.equal((await service.syncUserToNovaBank("owner")).ok, true);
  assert.equal((await store.getAccountById("local-current")).balance, 895);
});

test("NovaBank transfers import once with fees and owner-bound original IDs", async () => {
  const store = await fixture();
  assert.equal(await store.importNovaBankLedger("owner", "local-current", snapshot()), 1);
  assert.equal(await store.importNovaBankLedger("owner", "local-current", snapshot()), 0);
  assert.equal((await store.getAccountById("local-current")).balance, 895);
  const history = await store.getTransactionsForUser("owner");
  assert.equal(history.length, 1);
  assert.equal(history[0].novaBankTransactionId, transfer.id);
  assert.equal(history[0].novaBankUserId, "nova-owner");
  assert.equal(history[0].novaBankAccountId, "nova-current");
  assert.equal(history[0].counterparty, "Demo Recipient");
  assert.notEqual(ledger.novaBankImportRecords("other-owner", "other-account", snapshot()).transactions[0].id, history[0].id);
});

test("imported transfer receipts remain editable and a repeated import never undoes an edit", async () => {
  const store = await fixture();
  await store.importNovaBankLedger("owner", "local-current", snapshot());
  const tx = (await store.getTransactionsForUser("owner"))[0];
  const updated = await store.editTransactionForUser("owner", tx.id, edit.parseTransactionEdits({ amount: 125, fee: 10, createdAt: "2026-12-05T08:00:00.000Z", note: "Demo warning", noteType: "warning", novaBankTransactionId: "forged" }));
  assert.equal(updated.novaBankTransactionId, transfer.id);
  assert.equal((await store.getAccountById("local-current")).balance, 865);
  await store.importNovaBankLedger("owner", "local-current", snapshot());
  assert.equal((await store.getTransactionById(tx.id)).note, "Demo warning");
  assert.equal((await store.getTransactionById(tx.id)).amount, 125);
  assert.equal((await store.getAccountById("local-current")).balance, 865);
});

test("invalid or foreign ledger data cannot alter another account or partially import records", async () => {
  const store = await fixture();
  await assert.rejects(store.importNovaBankLedger("other-owner", "local-current", snapshot()));
  await assert.rejects(store.importNovaBankLedger("owner", "local-current", { ...snapshot(), currency: "EUR", transactions: [{ ...transfer, currency: "EUR" }] }));
  await assert.rejects(store.importNovaBankLedger("owner", "local-current", snapshot([transfer, { ...transfer, id: "second", amount: "invalid" }])));
  await assert.rejects(store.importNovaBankLedger("owner", "local-current", snapshot([transfer, transfer])));
  assert.equal((await store.getTransactionsForUser("owner")).length, 0);
  assert.equal((await store.getAccountById("local-current")).balance, 1000);
});

test("failed/refunded and reversed native transactions use NovaBank's actual balance contribution", async () => {
  const store = await fixture();
  await store.importNovaBankLedger("owner", "local-current", snapshot([{ ...transfer, status: "failed" }, { ...transfer, id: "reversed", status: "reversed" }]));
  assert.equal((await store.getAccountById("local-current")).balance, 995);
  assert.equal((await store.getTransactionsForUser("owner")).length, 2);
});

test("Firestore imports ledger and balance atomically and deduplicates concurrent retries", async () => {
  const records = new Map([["bankingAccounts/local-current", { id: "local-current", userId: "owner", balance: 1000, currency: "USD" }]]);
  let tail = Promise.resolve();
  const db = { collection: name => ({ doc: id => `${name}/${id}` }), runTransaction(fn) {
    const job = tail.then(async () => {
      const changes = new Map();
      const result = await fn({ get: async ref => ({ exists: records.has(ref), data: () => structuredClone(records.get(ref)) }), update: (ref, value) => changes.set(ref, { ...records.get(ref), ...value }), set: (ref, value) => changes.set(ref, value) });
      for (const [key, value] of changes) records.set(key, structuredClone(value));
      return result;
    }); tail = job.catch(() => {}); return job;
  } };
  const store = storeFor(db);
  const result = await Promise.all([store.importNovaBankLedger("owner", "local-current", snapshot()), store.importNovaBankLedger("owner", "local-current", snapshot())]);
  assert.equal(result.reduce((sum, count) => sum + count, 0), 1);
  assert.equal(records.get("bankingAccounts/local-current").balance, 895);
  assert.equal([...records.keys()].filter(key => key.startsWith("bankingTransactions/")).length, 1);
});

test("connector imports an original transfer, then sends edits back with the original NovaBank IDs", async () => {
  const store = await fixture();
  const calls = [];
  const service = load("../src/lib/banking/novabank-sync.ts", { "@/lib/banking/profile-photo": { parseProfilePhoto: value => value }, "@/lib/banking/store": { ...store, getBankingProfile: async () => ({ ownerUserId: "owner", userId: "bank_demo", email: "demo@example.test", firstName: "Demo", lastName: "User" }), repairStarterBankingData: async () => {} } }, {
    process: { env: { NOVABANK_SSO_SHARED_SECRET: "test-only-secret" } }, AbortSignal, console: { error() {} }, fetch: async (_url, init) => {
      const body = JSON.parse(init.body); calls.push(body);
      const acknowledged = body.transactions.some(tx => tx.novaBankTransactionId === transfer.id);
      return { ok: true, json: async () => ({ token: "test-token", ledgerSyncVersion: 2, nativeLedger: { ...snapshot(acknowledged ? [] : [transfer]), userId: "eazytool_bank_demo" } }) };
    },
  });
  assert.equal((await service.syncUserToNovaBank("owner")).ok, true);
  const tx = (await store.getTransactionsForUser("owner"))[0];
  assert.equal(calls[0].ledgerSyncVersion, 2);
  assert.equal((await store.getAccountById("local-current")).balance, 895);
  await store.editTransactionForUser("owner", tx.id, { note: "Edited demo receipt", noteType: "warning" });
  assert.equal((await service.syncUserToNovaBank("owner")).ok, true);
  assert.equal(calls[1].transactions[0].novaBankTransactionId, transfer.id);
  assert.equal(calls[1].transactions[0].novaBankUserId, "eazytool_bank_demo");
  assert.equal(calls[1].transactions[0].note, "Edited demo receipt");
  assert.equal((await store.getTransactionsForUser("owner")).length, 1);
  assert.equal((await store.getAccountById("local-current")).balance, 895);
});

test("customer and admin refresh routes return newly synchronized transfers, never the pre-sync snapshot", async () => {
  const calls = [];
  let allowed = false;
  const card = { id: "card", cardNumber: "test-number", cvv: "123", pin: "1234" };
  const deps = {
    "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) } },
    "@/lib/banking/verify-auth": { verifyCaller: async () => allowed ? { uid: "owner", email: "demo@example.test" } : null },
    "@/lib/licensing/verify-auth": { verifyAdminCaller: async () => allowed ? { uid: "admin" } : null },
    "@/lib/banking/session": { verifyBankingSession: async () => true },
    "@/lib/banking/bootstrap": { getOrBootstrapAccount: async () => ({ account: { balance: 1000 }, transactions: [], card }) },
    "@/lib/banking/novabank-sync": { syncUserToNovaBank: async () => { calls.push("sync"); return { ok: true }; } },
    "@/lib/banking/store": {
      getBankingProfile: async () => ({ passwordHash: "test-hash", email: "demo@example.test", firstName: "Demo", transactionPin: "hash" }),
      getCardForUser: async () => card,
      getAccountForUser: async () => { calls.push("read"); return { balance: 895 }; },
      getAccountsForUser: async () => [],
      getTransactionsForUser: async () => [{ ...transfer, userId: "owner" }],
    },
  };
  const own = load("../src/app/api/banking/account/route.ts", deps);
  const admin = load("../src/app/api/banking/admin/users/[uid]/route.ts", deps);
  assert.equal((await own.GET(new Request("https://example.test"))).status, 401);
  assert.equal((await admin.GET(new Request("https://example.test"), { params: Promise.resolve({ uid: "owner" }) })).status, 403);
  assert.equal(calls.length, 0);
  allowed = true;
  for (const response of [await own.GET(new Request("https://example.test")), await admin.GET(new Request("https://example.test"), { params: Promise.resolve({ uid: "owner" }) })]) {
    const body = await response.json();
    assert.equal(body.account.balance, 895);
    assert.equal(body.transactions[0].id, transfer.id);
    assert.equal(body.card.cardNumber, undefined);
    assert.equal(body.card.cvv, undefined);
    assert.equal(body.card.pin, undefined);
  }
  assert.equal(calls.join(","), "sync,read,sync,read");
});
