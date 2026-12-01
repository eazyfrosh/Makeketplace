import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

test("starter repair clears old fixtures and orphaned balances, preserves adjustments and is repeatable", async () => {
  const exports = {};
  const source = readFileSync(new URL("../src/lib/banking/store.ts", import.meta.url), "utf8");
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, global: {}, require: () => ({ adminDb: null, isAdminDbConfigured: false }),
  });
  await exports.createAccount({ id: "bacc_new", userId: "new", balance: 3045.18 });
  await exports.createAccount({ id: "bacc_other", userId: "other", balance: 500 });
  await exports.repairStarterBankingData("new");
  await exports.repairStarterBankingData("new");
  assert.equal((await exports.getAccountForUser("new")).balance, 0);
  assert.equal((await exports.getAccountForUser("other")).balance, 500);
  await exports.createAccount({ id: "bacc_used", userId: "used", balance: 3545.18 });
  for (const [i, amount, direction] of [[0,50,"credit"],[1,3200,"credit"],[2,84.32,"debit"],[3,120.5,"debit"]]) {
    await exports.createTransaction({ id: `btx_used_seed_${i}`, userId: "used", accountId: "bacc_used", amount, direction });
  }
  await exports.createTransaction({ id: "adjustment", userId: "used", accountId: "bacc_used", amount: 500, direction: "credit" });
  await exports.repairStarterBankingData("used");
  await exports.repairStarterBankingData("used");
  assert.equal((await exports.getAccountForUser("used")).balance, 500);
  assert.equal((await exports.getTransactionsForUser("used")).length, 1);
  assert.equal((await exports.getTransactionsForUser("used"))[0].id, "adjustment");
});
