import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

test("new banking users start empty and cannot inherit another user's balance or history", async () => {
  const accounts = new Map();
  const cards = new Map();
  const history = new Map();
  const source = readFileSync(new URL("../src/lib/banking/bootstrap.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  runInNewContext(compiled, {
    exports,
    require: (name) => name.endsWith("/format") ? { generateAccountNumber: () => "1234567890" } : {
      getAccountForUser: async (uid) => accounts.get(uid),
      repairStarterBankingData: async () => {},
      getCardForUser: async (uid) => cards.get(uid),
      getTransactionsForUser: async (uid) => history.get(uid) ?? [],
      createAccount: async (account) => accounts.set(account.userId, account),
      createCard: async (card) => cards.set(card.userId, card),
    },
  });
  const first = await exports.getOrBootstrapAccount("first", "First User");
  assert.equal(first.account.balance, 0);
  assert.equal(first.transactions.length, 0);
  first.account.balance = 500;
  history.set("first", [{ id: "adjustment", userId: "first", amount: 500 }]);
  const second = await exports.getOrBootstrapAccount("second", "Second User");
  assert.equal(second.account.balance, 0);
  assert.equal(second.transactions.length, 0);
  assert.equal(second.account.userId, "second");
  const existing = await exports.getOrBootstrapAccount("first", "First User");
  assert.equal(existing.account.balance, 500);
  assert.equal(existing.transactions[0].id, "adjustment");
});
