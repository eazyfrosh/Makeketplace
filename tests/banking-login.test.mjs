import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

function load({ legacy = false, response = {}, ok = true } = {}) {
  const exports = {};
  let calls = 0;
  const source = readFileSync(new URL("../src/lib/banking/verify-login.ts", import.meta.url), "utf8");
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, process: { env: { NEXT_PUBLIC_FIREBASE_API_KEY: "example" } }, AbortSignal,
    require: (id) => id === "server-only" ? {} : { verifySecret: () => legacy },
    fetch: async () => { calls++; return { ok, json: async () => response }; },
  });
  return { verify: exports.verifyBankingLogin, calls: () => calls };
}
const input = { uid: "alice", email: "alice@example.com", password: "fictional-password", passwordHash: "example-hash" };
test("existing banking passwords remain valid without a Firebase request", async () => {
  const helper = load({ legacy: true });
  assert.equal(await helper.verify(input), true);
  assert.equal(helper.calls(), 0);
});
test("EazyTool password login requires the same authenticated UID and email", async () => {
  assert.equal(await load({ response: { localId: "alice", email: input.email } }).verify(input), true);
  assert.equal(await load({ response: { localId: "bob", email: input.email } }).verify(input), false);
  assert.equal(await load({ response: { localId: "alice", email: "bob@example.com" } }).verify(input), false);
  assert.equal(await load({ ok: false }).verify(input), false);
});
