import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
const nodeRequire = createRequire(import.meta.url);
function load(path, dependencies) {
  const exports = {};
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, require: (id) => { if (id === "server-only") return {}; if (id === "node:crypto") return nodeRequire(id); if (id in dependencies) return dependencies[id]; throw new Error(id); },
  });
  return exports;
}
test("multiple profiles are isolated per owner, including identical emails, and duplicates cannot overwrite profiles", async () => {
  const records = new Map();
  const ref = (collection, id) => ({ key: `${collection}/${id}`, get: async () => ({ data: () => records.get(`${collection}/${id}`) }) });
  const db = {
    collection: (name) => ({ doc: (id) => ref(name, id) }),
    runTransaction: async (callback) => callback({
      get: async (document) => ({ exists: records.has(document.key) }),
      create: (document, data) => { if (records.has(document.key)) throw new Error("exists"); records.set(document.key, data); },
    }),
  };
  const profiles = load("../src/lib/banking/owned-profiles.ts", {
    "@/lib/licensing/admin-db": { adminDb: db },
    "@/lib/banking/store": { getBankingProfile: async (id) => records.get(`bankingProfiles/${id}`) ?? null },
  });
  const first = { userId: "bank_first", ownerUserId: "owner-a", email: "first@example.com", firstName: "First", passwordHash: "hash-a" };
  const second = { userId: "bank_second", ownerUserId: "owner-a", email: "second@example.com", firstName: "Second", passwordHash: "hash-b" };
  const other = { userId: "bank_other", ownerUserId: "owner-b", email: first.email, firstName: "Other", passwordHash: "hash-c" };
  for (const profile of [first, second, other]) await profiles.createOwnedBankingProfile(profile);
  assert.equal((await profiles.findOwnedBankingProfile("owner-a", first.email)).userId, first.userId);
  assert.equal((await profiles.findOwnedBankingProfile("owner-a", second.email)).userId, second.userId);
  assert.equal((await profiles.findOwnedBankingProfile("owner-b", first.email)).userId, other.userId);
  assert.equal(await profiles.findOwnedBankingProfile("owner-b", second.email), null);
  assert.equal(await profiles.findOwnedBankingProfile("unrelated", first.email), null);
  await assert.rejects(profiles.createOwnedBankingProfile({ ...first, userId: "duplicate" }), /already registered/);
  assert.equal(records.has("bankingProfiles/duplicate"), false);
});
test("data authorization rejects another owner and mismatched stored ownership", async () => {
  let owner = { uid: "owner-a", email: "owner@example.com", role: "customer" };
  let session = { profileId: "bank_first", ownerUserId: "owner-a" };
  let profile = { userId: "bank_first", ownerUserId: "owner-a", email: "first@example.com" };
  const auth = load("../src/lib/banking/verify-auth.ts", {
    "@/lib/licensing/verify-auth": { verifyCaller: async () => owner },
    "@/lib/banking/session": { readBankingSession: async () => session },
    "@/lib/banking/store": { getBankingProfile: async () => profile },
  });
  assert.equal((await auth.verifyCaller({})).uid, "bank_first");
  owner = { ...owner, uid: "owner-b" };
  assert.equal(await auth.verifyCaller({}), null);
  owner = { ...owner, uid: "owner-a" };
  profile = { ...profile, ownerUserId: "owner-b" };
  assert.equal(await auth.verifyCaller({}), null);
  session = null;
  assert.equal(await auth.verifyCaller({}), null);
});
test("all non-admin banking data routes require the active owned profile", () => {
  for (const route of ["account", "accounts", "account/adjust-balance", "account/status", "cards/freeze", "cards/reveal", "cards/replace", "pin", "profile", "transfer", "transactions/[txId]", "sso/novabank"]) {
    const source = readFileSync(new URL(`../src/app/api/banking/${route}/route.ts`, import.meta.url), "utf8");
    assert.match(source, /import \{ verifyCaller \} from "@\/lib\/banking\/verify-auth"/);
  }
});
