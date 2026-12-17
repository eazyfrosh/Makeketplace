import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import ts from "typescript";

const nodeRequire = createRequire(import.meta.url);

function load(path, dependencies = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports, Date, global: {}, console: { error() {} },
    require(name) { if (name in dependencies) return dependencies[name]; throw new Error(name); },
  });
  return exports;
}
const edit = load("../src/lib/banking/transaction-edit.ts");
const nativeLedger = load("../src/lib/banking/novabank-ledger.ts", { "server-only": {}, "node:crypto": nodeRequire("node:crypto"), "./transaction-edit": edit });
const original = { id: "tx-demo", userId: "owner", accountId: "second-account", type: "transfer_international", direction: "debit", amount: 100, currency: "USD", status: "pending", reference: "DEMO-REF", description: "Demo shipment", fee: 5, createdAt: "2026-12-06T09:30:12.456Z" };
const account = { id: "second-account", userId: "owner", balance: 895, currency: "USD" };
function storeFor(adminDb = null) {
  return load("../src/lib/banking/store.ts", {
    "@/lib/licensing/admin-db": { adminDb, isAdminDbConfigured: Boolean(adminDb) },
    "@/lib/banking/identity": {}, "@/lib/banking/transaction-edit": edit,
    "@/lib/banking/novabank-ledger": nativeLedger,
  });
}
async function fixture() {
  const store = storeFor();
  await store.createTransaction({ ...original });
  await store.createAccount({ ...account });
  await store.createAccount({ id: "primary-account", userId: "owner", balance: 400 });
  return store;
}

test("deletion is owned, repeatable, keeps balances unchanged and leaves no editable receipt", async () => {
  const store = await fixture();
  await assert.rejects(store.deleteTransactionForUser("stranger", original.id), error => error.status === 404);
  await assert.rejects(store.deleteTransactionForUser("owner", "missing"), error => error.status === 404);
  await Promise.all([store.deleteTransactionForUser("owner", original.id), store.deleteTransactionForUser("owner", original.id)]);
  assert.equal(await store.getTransactionById(original.id), null);
  assert.equal((await store.getTransactionsForUser("owner")).length, 0);
  assert.equal((await store.getAccountById(account.id)).balance, account.balance);
  assert.equal((await store.getAccountById("primary-account")).balance, 400);
  const tombstones = await store.getDeletedTransactionsForUser("owner");
  assert.equal(tombstones.length, 1);
  assert.equal(tombstones[0].description, undefined); // Only retain synchronization identifiers.
  await assert.rejects(store.editTransactionForUser("owner", original.id, { amount: 5 }), error => error.status === 404);
  await assert.rejects(store.deleteTransactionForUser("stranger", original.id), error => error.status === 404);
});

test("Firestore deletion commits the tombstone and receipt removal atomically, including concurrent retries", async () => {
  const records = new Map([[`bankingTransactions/${original.id}`, { ...original }], [`bankingAccounts/${account.id}`, { ...account }]]);
  let tail = Promise.resolve();
  const db = { collection: name => ({ doc: id => `${name}/${id}` }), runTransaction(fn) {
    const job = tail.then(async () => {
      const changes = new Map();
      const result = await fn({ get: async ref => ({ exists: records.has(ref), data: () => structuredClone(records.get(ref)) }), set: (ref, value) => changes.set(ref, value), delete: ref => changes.set(ref, null) });
      for (const [key, value] of changes) value === null ? records.delete(key) : records.set(key, structuredClone(value));
      return result;
    }); tail = job.catch(() => {}); return job;
  } };
  const store = storeFor(db);
  await Promise.all([store.deleteTransactionForUser("owner", original.id), store.deleteTransactionForUser("owner", original.id)]);
  assert.equal(records.has(`bankingTransactions/${original.id}`), false);
  assert.equal(records.get(`bankingDeletedTransactions/${original.id}`).accountId, account.id);
  assert.equal(records.get(`bankingAccounts/${account.id}`).balance, account.balance);
});

test("deleting the final receipt does not trigger the legacy empty-starter balance repair", async () => {
  const store = await fixture();
  await store.createAccount({ ...account, id: "bacc_legacy", userId: "legacy", balance: 3045.18 });
  await store.createTransaction({ ...original, id: "legacy-real-receipt", accountId: "bacc_legacy", userId: "legacy" });
  await store.deleteTransactionForUser("legacy", "legacy-real-receipt");
  await store.repairStarterBankingData("legacy");
  assert.equal((await store.getAccountById("bacc_legacy")).balance, 3045.18);
});

test("delete routes enforce both sessions and ownership, return pending synchronization without undoing deletion", async () => {
  const store = await fixture();
  let caller = null, session = false, admin = null, calls = 0;
  const deps = {
    "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) } },
    "@/lib/banking/store": store, "@/lib/banking/transaction-edit": edit,
    "@/lib/banking/verify-auth": { verifyCaller: async () => caller },
    "@/lib/banking/session": { verifyBankingSession: async () => session },
    "@/lib/licensing/verify-auth": { verifyAdminCaller: async () => admin },
    "@/lib/banking/novabank-sync": { syncDeletedTransactionToNovaBank: async () => { calls++; return { novaBankSynced: false, syncWarning: "Synchronization pending." }; } },
  };
  const own = load("../src/app/api/banking/transactions/[txId]/route.ts", deps);
  const support = load("../src/app/api/banking/admin/users/[uid]/transactions/[txId]/route.ts", deps);
  const params = { params: Promise.resolve({ uid: "owner", txId: original.id }) };
  const request = () => new Request("https://example.test/transaction", { method: "DELETE" });
  assert.equal((await own.DELETE(request(), params)).status, 401);
  caller = { uid: "owner" };
  assert.equal((await own.DELETE(request(), params)).status, 401);
  session = true; caller = { uid: "stranger" };
  assert.equal((await own.DELETE(request(), params)).status, 404);
  assert.equal((await support.DELETE(request(), params)).status, 403);
  assert.equal(calls, 0);
  caller = { uid: "owner" };
  const response = await own.DELETE(request(), params);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).novaBankSynced, false);
  assert.equal(await store.getTransactionById(original.id), null);
  admin = { uid: "admin" };
  assert.equal((await support.DELETE(request(), params)).status, 200);
  assert.equal((await store.getAccountById(account.id)).balance, account.balance);
});

test("valid date/time and zero fee are accepted; malformed, negative, nonfinite and fractional fees are rejected", () => {
  const saved = edit.parseTransactionEdits({ createdAt: "2026-12-10T15:45:00.000Z", fee: 0, userId: "attacker", accountId: "other" });
  assert.equal(saved.fee, 0);
  assert.equal(saved.userId, undefined);
  assert.equal(saved.accountId, undefined);
  for (const fee of [-1, null, "5", NaN, Infinity, 1.001, 1e20]) assert.throws(() => edit.parseTransactionEdits({ fee }));
  for (const date of ["", "invalid", "2026-02-31T12:00:00.000Z", "2026-12-06", null, 42]) assert.throws(() => edit.parseTransactionEdits({ createdAt: date }));
  for (const amount of [0, -1, "20", Infinity, NaN]) assert.throws(() => edit.parseTransactionEdits({ amount }));
});

test("local date/time round trips across timezones and invalid calendar dates are rejected", () => {
  const previous = process.env.TZ;
  try {
    for (const zone of ["Africa/Lagos", "America/New_York", "UTC"]) {
      process.env.TZ = zone;
      const fields = edit.transactionDateFields("2026-12-06T23:30:12.000Z");
      assert.equal(edit.transactionTimestamp(fields.date, fields.time), "2026-12-06T23:30:12.000Z");
    }
    process.env.TZ = "America/New_York";
    assert.throws(() => edit.transactionTimestamp("2026-03-08", "02:30")); // daylight-saving gap
    assert.throws(() => edit.transactionTimestamp("2026-02-31", "12:00"));
    assert.throws(() => edit.transactionTimestamp("2026-12-06", "25:00"));
    assert.throws(() => edit.transactionTimestamp("", ""));
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});

test("notes and warnings validate as bounded plain text; omitted fields preserve existing messages", () => {
  const parsed = edit.parseTransactionEdits({ note: "  First line\r\nSecond line  ", noteType: "warning" });
  assert.equal(parsed.note, "First line\nSecond line");
  assert.equal(parsed.noteType, "warning");
  assert.equal(edit.parseTransactionEdits({ note: "x".repeat(2000) }).note.length, 2000);
  for (const note of [null, 7, {}, "x".repeat(2001)]) assert.throws(() => edit.parseTransactionEdits({ note }));
  for (const noteType of [null, "alert", "WARNING", true]) assert.throws(() => edit.parseTransactionEdits({ noteType }));
  const existing = { ...original, note: "Keep this message", noteType: "note" };
  const updated = edit.applyTransactionEdits(existing, edit.parseTransactionEdits({ description: "Changed description" }));
  assert.equal(updated.note, existing.note);
  assert.equal(updated.noteType, "note");
});

test("message edits persist, can change type or clear, and do not change dates, fees or balances", async () => {
  const store = await fixture();
  await store.editTransactionForUser("owner", original.id, edit.parseTransactionEdits({ note: "First line\nSecond line", noteType: "note" }));
  const saved = (await store.getTransactionsForUser("owner"))[0];
  assert.equal(saved.note, "First line\nSecond line");
  assert.equal(saved.noteType, "note");
  await store.editTransactionForUser("owner", original.id, edit.parseTransactionEdits({ noteType: "warning" }));
  assert.equal((await store.getTransactionById(original.id)).noteType, "warning");
  await store.editTransactionForUser("owner", original.id, edit.parseTransactionEdits({ note: "   " }));
  const cleared = await store.getTransactionById(original.id);
  assert.equal(cleared.note, "");
  assert.equal(cleared.createdAt, original.createdAt);
  assert.equal(cleared.fee, original.fee);
  assert.equal((await store.getAccountById(account.id)).balance, account.balance);
});

test("receipt notes escape HTML, retain line breaks and hide blank messages", () => {
  const { TransactionNote } = load("../src/components/banking/transaction-note.tsx", {
    "react/jsx-runtime": nodeRequire("react/jsx-runtime"), "lucide-react": nodeRequire("lucide-react"),
    "@/lib/utils": { cn: (...parts) => parts.filter(Boolean).join(" ") },
  });
  const markup = renderToStaticMarkup(TransactionNote({ note: '<script>alert("demo")</script>\nSecond line', noteType: "warning" }));
  assert.ok(markup.includes('aria-label="Transaction warning"'));
  assert.ok(markup.includes("&lt;script&gt;"));
  assert.equal(markup.includes("<script>"), false);
  assert.ok(markup.includes("\nSecond line"));
  assert.equal(TransactionNote({ note: "  " }), null);
  assert.ok(renderToStaticMarkup(TransactionNote({ note: "Plain note" })).includes('aria-label="Transaction note"'));
});

test("date-only edits preserve the balance, amount, fee and exact original instant when omitted", async () => {
  const store = await fixture();
  const next = await store.editTransactionForUser("owner", original.id, edit.parseTransactionEdits({ createdAt: "2026-12-11T14:30:00.000Z" }));
  assert.equal(next.createdAt, "2026-12-11T14:30:00.000Z");
  assert.equal(next.amount, 100);
  assert.equal(next.fee, 5);
  assert.equal((await store.getAccountById(account.id)).balance, 895);
  const untouched = edit.applyTransactionEdits(original, { description: "New description" });
  assert.equal(untouched.createdAt, original.createdAt);
});

test("fee deltas apply exactly once to the transaction's account and zero refunds the former fee", async () => {
  const store = await fixture();
  await store.editTransactionForUser("owner", original.id, { fee: 8.25 });
  await store.editTransactionForUser("owner", original.id, { fee: 8.25 });
  assert.equal((await store.getAccountById(account.id)).balance, 891.75);
  assert.equal((await store.getAccountById("primary-account")).balance, 400);
  await store.editTransactionForUser("owner", original.id, { fee: 0 });
  assert.equal((await store.getAccountById(account.id)).balance, 900);
});

test("combined direction, amount and fee changes reconcile without double charging", async () => {
  const store = await fixture();
  await store.editTransactionForUser("owner", original.id, { amount: 200, direction: "credit", fee: 10 });
  assert.equal((await store.getAccountById(account.id)).balance, 1190);
  const saved = await store.getTransactionById(original.id);
  assert.equal(saved.fee, 10);
  assert.equal(saved.direction, "credit");
});

test("wrong owner and negative-balance edits cannot change either record", async () => {
  const store = await fixture();
  await assert.rejects(store.editTransactionForUser("other-owner", original.id, { fee: 0 }), error => error.status === 404);
  await assert.rejects(store.editTransactionForUser("owner", original.id, { fee: 1000 }), error => error.status === 400);
  assert.equal((await store.getAccountById(account.id)).balance, 895);
  assert.equal((await store.getTransactionById(original.id)).fee, 5);
});

test("Firestore saves ledger and balance atomically and reconciles concurrent/repeated edits from the latest record", async () => {
  const records = new Map([[`bankingTransactions/${original.id}`, { ...original }], [`bankingAccounts/${account.id}`, { ...account }]]);
  let tail = Promise.resolve();
  const db = { collection: name => ({ doc: id => `${name}/${id}` }), runTransaction(fn) {
    const job = tail.then(async () => {
      const changes = new Map();
      const result = await fn({ get: async ref => ({ exists: records.has(ref), data: () => structuredClone(records.get(ref)) }), update: (ref, value) => changes.set(ref, { ...records.get(ref), ...value }), set: (ref, value) => changes.set(ref, value) });
      for (const [key, value] of changes) records.set(key, structuredClone(value));
      return result;
    });
    tail = job.catch(() => {});
    return job;
  } };
  const store = storeFor(db);
  await Promise.all([store.editTransactionForUser("owner", original.id, { fee: 8 }), store.editTransactionForUser("owner", original.id, { fee: 11 }), store.editTransactionForUser("owner", original.id, { fee: 11 })]);
  assert.equal(records.get(`bankingAccounts/${account.id}`).balance, 889);
  assert.equal(records.get(`bankingTransactions/${original.id}`).fee, 11);
  await assert.rejects(store.editTransactionForUser("owner", original.id, { amount: 5000 }));
  assert.equal(records.get(`bankingAccounts/${account.id}`).balance, 889);
  assert.equal(records.get(`bankingTransactions/${original.id}`).amount, 100);
});

test("admin and self-service routes enforce authentication and ownership before saving date/time/fee", async () => {
  const store = await fixture();
  let admin = null;
  let caller = null;
  let session = false;
  let syncAvailable = true;
  const synced = [];
  const deps = {
    "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
    "@/lib/licensing/verify-auth": { verifyAdminCaller: async () => admin },
    "@/lib/banking/verify-auth": { verifyCaller: async () => caller },
    "@/lib/banking/session": { verifyBankingSession: async () => session },
    "@/lib/banking/store": store, "@/lib/banking/transaction-edit": edit,
    "@/lib/banking/novabank-sync": { syncEditedTransactionToNovaBank: async uid => {
      synced.push({ uid, transaction: await store.getTransactionById(original.id) });
      return { novaBankSynced: syncAvailable, syncWarning: syncAvailable ? null : "Saved locally; NovaBank unavailable." };
    } },
  };
  const adminRoute = load("../src/app/api/banking/admin/users/[uid]/transactions/[txId]/route.ts", deps);
  const ownRoute = load("../src/app/api/banking/transactions/[txId]/route.ts", deps);
  const request = body => new Request("https://example.test/transactions/demo", { method: "PATCH", body: JSON.stringify(body) });
  const params = { params: Promise.resolve({ uid: "owner", txId: original.id }) };
  assert.equal((await adminRoute.PATCH(request({ fee: 9 }), params)).status, 403);
  assert.equal((await ownRoute.PATCH(request({ fee: 9 }), params)).status, 401);
  admin = { uid: "admin" };
  assert.equal((await adminRoute.PATCH(request({ fee: -1 }), params)).status, 400);
  assert.equal(synced.length, 0);
  const response = await adminRoute.PATCH(request({ fee: 9, createdAt: "2026-12-11T13:25:00.000Z", note: "Demo warning", noteType: "warning" }), params);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.transaction.createdAt, "2026-12-11T13:25:00.000Z");
  assert.equal(body.transaction.note, "Demo warning");
  assert.equal(body.transaction.noteType, "warning");
  assert.equal(body.novaBankSynced, true);
  assert.equal(synced[0].uid, "owner");
  assert.equal(synced[0].transaction.note, "Demo warning");
  caller = { uid: "other-owner" };
  assert.equal((await ownRoute.PATCH(request({ fee: 0 }), params)).status, 401);
  session = true;
  assert.equal((await ownRoute.PATCH(request({ fee: 0, userId: "owner" }), params)).status, 404);
  caller = { uid: "owner" };
  assert.equal((await ownRoute.PATCH(request({ note: { html: "bad" } }), params)).status, 400);
  assert.equal((await ownRoute.PATCH(request({ fee: 0 }), params)).status, 200);
  assert.equal((await store.getTransactionById(original.id)).note, "Demo warning");
  syncAvailable = false;
  const offline = await ownRoute.PATCH(request({ note: "Saved while NovaBank is offline", noteType: "note" }), params);
  assert.equal(offline.status, 200);
  assert.equal((await offline.json()).novaBankSynced, false);
  assert.equal((await store.getTransactionById(original.id)).note, "Saved while NovaBank is offline");
  assert.equal((await store.getAccountById(account.id)).balance, 900);
});
