import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

function fixture() {
  const calls = [];
  const transaction = { id: "demo-tx", accountId: "account_demo", type: "deposit", direction: "credit", amount: 100, currency: "USD", status: "completed", reference: "DEMO", description: "Demo transaction", fee: 0, createdAt: "2026-12-06T10:00:00.000Z", note: "Line one\nLine two", noteType: "warning" };
  let fail = false;
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL("../src/lib/banking/novabank-sync.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, AbortSignal, process: { env: { NOVABANK_SSO_SHARED_SECRET: "test-only-secret" } }, console: { error() {} },
    require: name => name === "server-only" ? {} : {
      parseProfilePhoto: value => value,
      getBankingProfile: async () => { if (fail) throw new Error("database unavailable"); return { email: "demo@example.test", firstName: "Demo", lastName: "User", ownerUserId: "owner", userId: "bank_demo" }; },
      repairStarterBankingData: async () => {}, getAccountForUser: async () => ({ id: "account_demo", balance: 100 }), getAccountsForUser: async () => [], getDeletedTransactionsForUser: async () => [], getTransactionsForUser: async () => [transaction], importNovaBankLedger: async () => 0,
    },
    fetch: async (url, options) => { calls.push({ url, options, body: JSON.parse(options.body) }); return { ok: true, json: async () => ({ token: "test-only-token", ledgerSyncVersion: 2, nativeLedger: { userId: "eazytool_bank_demo", accountId: "nova-account", currency: "USD", transactions: [] } }) }; },
  });
  return { service: exports, transaction, calls, fail: () => { fail = true; } };
}

test("EazyTool sends saved notes, warning types and explicit clears through the authenticated NovaBank adapter", async () => {
  const app = fixture();
  assert.equal((await app.service.syncEditedTransactionToNovaBank("bank_demo")).novaBankSynced, true);
  assert.equal(app.calls[0].url, "https://novabankofficial.app/api/sso/provision");
  assert.equal(app.calls[0].body.transactions[0].note, "Line one\nLine two");
  assert.equal(app.calls[0].body.transactions[0].noteType, "warning");
  assert.equal(app.calls[0].body.bankingProfileId, "bank_demo");
  delete app.transaction.note;
  delete app.transaction.noteType;
  await app.service.syncEditedTransactionToNovaBank("bank_demo");
  assert.equal(app.calls[1].body.transactions[0].note, "");
  assert.equal(app.calls[1].body.transactions[0].noteType, "note");
  assert.equal(app.calls[1].body.transactions[0].id, app.calls[0].body.transactions[0].id);
});

test("sync failure is reported without throwing or returning a token or provider internals", async () => {
  const app = fixture();
  app.fail();
  const result = await app.service.syncEditedTransactionToNovaBank("bank_demo");
  assert.equal(result.novaBankSynced, false);
  assert.ok(result.syncWarning.includes("Transaction saved in EazyTool"));
  assert.equal(JSON.stringify(result).includes("database unavailable"), false);
  assert.equal(JSON.stringify(result).includes("test-only"), false);
});
