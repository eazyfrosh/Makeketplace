import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const nodeRequire = createRequire(import.meta.url);
function load(file, dependencies = {}, env = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  runInNewContext(code, { exports, Buffer, Date, URL, process: { env }, require(name) {
    if (name === "server-only") return {};
    if (name === "node:crypto") return nodeRequire(name);
    if (name === "next/server") return { NextResponse: { json: (data, init) => Response.json(data, init) } };
    if (name in dependencies) return dependencies[name];
    throw new Error(name);
  } });
  return exports;
}
const secret = load("../src/lib/banking/crypto.ts");
const password = "Fictional-demo-password!42";
const profile = { userId: "bank-a", ownerUserId: "owner-a", email: "bank@example.test", passwordHash: secret.hashSecret(password), transactionPin: secret.hashSecret("1234") };

test("encrypted passwords round-trip with random nonces and are bound to the owner, profile, email and current hash", () => {
  const env = { BANKING_CREDENTIAL_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64") };
  const crypto = load("../src/lib/banking/credential-crypto.ts", {}, env);
  const record = crypto.encryptBankingPassword(profile, password);
  assert.equal(crypto.decryptBankingPassword(profile, record), password);
  assert.notEqual(record.iv, crypto.encryptBankingPassword(profile, password).iv);
  assert.equal(JSON.stringify(record).includes(password), false);
  for (const changed of [{ ownerUserId: "owner-b" }, { userId: "bank-b" }, { email: "other@example.test" }, { passwordHash: "changed" }]) assert.throws(() => crypto.decryptBankingPassword({ ...profile, ...changed }, record));
  const bytes = Buffer.from(record.ciphertext, "base64"); bytes[0] ^= 1;
  assert.throws(() => crypto.decryptBankingPassword(profile, { ...record, ciphertext: bytes.toString("base64") }));
  env.BANKING_CREDENTIAL_ENCRYPTION_KEY = Buffer.alloc(32, 8).toString("base64");
  assert.throws(() => crypto.decryptBankingPassword(profile, record));
});

test("no ephemeral encryption key or invalid-key fallback; dedicated and fallback keys are purpose separated", () => {
  const env = {};
  const crypto = load("../src/lib/banking/credential-crypto.ts", {}, env);
  assert.equal(crypto.bankingCredentialStorageConfigured(), false);
  assert.throws(() => crypto.encryptBankingPassword(profile, password));
  env.BANKING_SESSION_JWT_SECRET = "s".repeat(64);
  assert.equal(crypto.bankingCredentialStorageConfigured(), true);
  const record = crypto.encryptBankingPassword(profile, password);
  assert.equal(crypto.decryptBankingPassword(profile, record), password);
  env.BANKING_CREDENTIAL_ENCRYPTION_KEY = "invalid";
  assert.equal(crypto.bankingCredentialStorageConfigured(), false);
  delete env.BANKING_CREDENTIAL_ENCRYPTION_KEY;
  env.NOVABANK_SSO_SHARED_SECRET = env.BANKING_SESSION_JWT_SECRET;
  delete env.BANKING_SESSION_JWT_SECRET;
  assert.equal(crypto.decryptBankingPassword(profile, record), password);
});

test("vault captures only a matching banking password; storage failures do not break login", async () => {
  const records = new Map();
  const env = { BANKING_SESSION_JWT_SECRET: "s".repeat(64) };
  const crypto = load("../src/lib/banking/credential-crypto.ts", {}, env);
  const db = { adminDb: { collection: name => ({ doc: id => ({ async set(data) { records.set(`${name}/${id}`, data); }, async get() { return { exists: records.has(`${name}/${id}`), data: () => records.get(`${name}/${id}`) }; } }) }) } };
  const vault = load("../src/lib/banking/credential-vault.ts", { "@/lib/licensing/admin-db": db, "@/lib/banking/crypto": secret, "./credential-crypto": crypto });
  assert.equal(await vault.saveVerifiedBankingPassword(profile, "Unrelated EazyTool password"), false);
  assert.equal(records.size, 0);
  assert.equal(await vault.saveVerifiedBankingPassword(profile, password), true);
  assert.equal(crypto.decryptBankingPassword(profile, await vault.getSavedBankingPassword(profile.userId)), password);
  db.adminDb.collection = () => { throw new Error("storage unavailable"); };
  assert.equal(await vault.saveVerifiedBankingPassword(profile, password), false);
});

function api() {
  const state = { caller: { uid: profile.userId }, pinAllowed: true, configured: true, saved: true, decryptFails: false, vaultReads: 0, decrypts: 0 };
  const route = load("../src/app/api/banking/credentials/route.ts", {
    "@/lib/banking/verify-auth": { verifyCaller: async () => state.caller },
    "@/lib/banking/store": { getBankingProfile: async uid => uid === profile.userId ? profile : null, checkAndRecordPinAttempt: async () => ({ allowed: state.pinAllowed }), resetPinAttempts: async () => {} },
    "@/lib/banking/crypto": secret,
    "@/lib/banking/credential-crypto": { bankingCredentialStorageConfigured: () => state.configured, decryptBankingPassword: () => { state.decrypts++; if (state.decryptFails) throw new Error("internal crypto error"); return password; } },
    "@/lib/banking/credential-vault": { getSavedBankingPassword: async () => { state.vaultReads++; return state.saved ? { ciphertext: "encrypted-only" } : null; } },
  });
  const get = (id = profile.userId) => route.GET(new Request("https://example.test/api/banking/credentials", { headers: { "x-banking-profile": id } }));
  const post = (pin = "1234", id = profile.userId) => route.POST(new Request("https://example.test/api/banking/credentials", { method: "POST", headers: { "x-banking-profile": id }, body: JSON.stringify({ pin, profileId: "attacker-selected-id" }) }));
  return { state, get, post };
}

test("metadata never includes password/hash/ciphertext, and every response prevents caching", async () => {
  const app = api();
  const result = await app.get();
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(Object.keys(await result.json()).sort(), ["configured", "email", "hasPin", "passwordSaved"]);
  assert.equal(app.state.decrypts, 0);
  app.state.configured = false;
  assert.equal((await (await app.get()).json()).passwordSaved, false);
});

test("only an active owned profile with a correct, rate-limited PIN can reveal", async () => {
  const app = api();
  app.state.caller = null;
  assert.equal((await app.get()).status, 401);
  assert.equal((await app.post()).status, 401);
  app.state.caller = { uid: profile.userId };
  assert.equal((await app.get("other-bank")).status, 409);
  assert.equal((await app.post("1234", "other-bank")).status, 409);
  assert.equal((await app.post("0000")).status, 401);
  assert.equal(app.state.vaultReads, 0);
  app.state.pinAllowed = false;
  assert.equal((await app.post()).status, 429);
  assert.equal(app.state.decrypts, 0);
  app.state.pinAllowed = true;
  const response = await app.post();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { email: profile.email, password });
});

test("old hashes are never invented as passwords and crypto failures return safe recovery messages", async () => {
  const app = api(); app.state.saved = false;
  assert.equal((await app.post()).status, 409);
  app.state.saved = true; app.state.decryptFails = true;
  const response = await app.post();
  assert.equal(response.status, 409);
  const body = await response.text();
  assert.equal(body.includes("internal crypto error"), false);
  assert.equal(body.includes(password), false);
});

test("successful banking login captures only after verification, while failed logins never capture", async () => {
  const captured = [];
  const route = load("../src/app/api/banking/auth/login/route.ts", {
    "@/lib/licensing/verify-auth": { verifyCaller: async () => ({ uid: "owner-a", email: "owner@example.test" }) },
    "@/lib/banking/verify-login": { verifyBankingLogin: async () => false },
    "@/lib/banking/session": { signBankingSession: async () => "test-session" },
    "@/lib/banking/store": { checkAndRecordPinAttempt: async () => ({ allowed: true, remaining: 4 }), resetPinAttempts: async () => {} },
    "@/lib/banking/owned-profiles": { findOwnedBankingProfile: async (owner, email) => owner === "owner-a" && email === profile.email ? profile : null },
    "@/lib/banking/crypto": secret,
    "@/lib/banking/novabank": { syncNovaBankCredential: async () => ({ ok: true }) },
    "@/lib/banking/credential-vault": { saveVerifiedBankingPassword: async (savedProfile, value) => captured.push([savedProfile.userId, value]) },
  });
  const request = value => new Request("https://example.test/login", { method: "POST", body: JSON.stringify({ email: profile.email, password: value }) });
  assert.equal((await route.POST(request("Wrong password"))).status, 401);
  assert.equal(captured.length, 0);
  assert.equal((await route.POST(request(password))).status, 200);
  assert.deepEqual(captured, [[profile.userId, password]]);
});

test("new banking registrations pass their own profile to encrypted capture without returning the password", async () => {
  const saved = [];
  const captured = [];
  const route = load("../src/app/api/banking/auth/register/route.ts", {
    "@/lib/licensing/verify-auth": { verifyCaller: async () => ({ uid: "owner-a" }) },
    "@/lib/banking/crypto": secret,
    "@/lib/banking/session": { signBankingSession: async () => "test-session" },
    "@/lib/banking/store": { checkAndRecordPinAttempt: async () => ({ allowed: true }) },
    "@/lib/banking/bootstrap": { getOrBootstrapAccount: async () => {} },
    "@/lib/banking/owned-profiles": { createOwnedBankingProfile: async record => saved.push(record) },
    "@/lib/banking/novabank": { syncNovaBankCredential: async () => ({ ok: true }) },
    "@/lib/banking/credential-vault": { saveVerifiedBankingPassword: async (record, value) => captured.push([record, value]) },
  });
  const response = await route.POST(new Request("https://example.test/register", { method: "POST", body: JSON.stringify({ email: profile.email, firstName: "Demo", lastName: "User", password }) }));
  assert.equal(response.status, 200);
  assert.equal(saved[0].ownerUserId, "owner-a");
  assert.equal(secret.verifySecret(password, saved[0].passwordHash), true);
  assert.equal(captured[0][0].userId, saved[0].userId);
  assert.equal(captured[0][1], password);
  assert.equal((await response.text()).includes(password), false);
});
