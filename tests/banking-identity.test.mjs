import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

test("banking identity resolves the requested EazyTool UID with its own name and authenticated email", async () => {
  const users = { alice: { email: "alice@example.com", displayName: "Alice Example" }, bob: { email: "bob@example.com", displayName: "Bob Other" }, disabled: { email: "disabled@example.com", disabled: true } };
  const exports = {};
  const source = readFileSync(new URL("../src/lib/banking/identity.ts", import.meta.url), "utf8");
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, require: (id) => id === "server-only" ? {} : {
      adminAuth: { getUser: async (uid) => users[uid] },
      adminDb: { collection: () => ({ doc: (uid) => ({ get: async () => ({ data: () => ({ name: `${uid} saved profile`, email: "untrusted@example.com" }) }) }) }) },
    },
  });
  const alice = await exports.getBankingIdentity("alice");
  const bob = await exports.getBankingIdentity("bob");
  assert.equal(alice.email, "alice@example.com");
  assert.equal(alice.firstName, "Alice");
  assert.equal(alice.lastName, "Example");
  assert.equal(bob.email, "bob@example.com");
  assert.equal(bob.firstName, "Bob");
  await assert.rejects(exports.getBankingIdentity("disabled"), /active EazyTool account/);
});
