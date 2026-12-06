import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const source = path => readFileSync(new URL(path, import.meta.url), "utf8");
function load(path, deps, env = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(source(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => { if (name in deps) return deps[name]; throw Error(`Unexpected dependency ${name}`); }, process: { env }, Date, Error, console: { error() {} } });
  return exports;
}
const sender = env => load("../src/lib/receipt-email/sender.ts", { "server-only": {}, "node:crypto": require("node:crypto"), zod: require("zod") }, env).getSharedEmailSender();
const schema = load("../src/lib/receipt-email/validation.ts", { zod: require("zod") });
const identity = sender({});
const input = { requestId: "eab12ac9-c2aa-4c12-9ff0-c197c6b7da8d", templateId: "design-1", mode: "delivery", recipientEmail: "recipient@example.com", recipientConsentConfirmed: true };

function harness(options = {}) {
  const sends = new Map(); const calls = []; const limits = [];
  const user = { uid: "user-1", email: "owner@example.com", role: "customer" };
  const template = { id: "design-1", userId: user.uid, schemaVersion: 2, name: "Demo", category: "announcement", brandName: "User brand", subject: "Demo update", senderEmail: "spoof@other.test", senderName: "Other Brand" };
  const store = {
    getReceiptSend: async id => sends.get(id) ?? null,
    getReceiptTemplate: async () => options.foreign ? { ...template, userId: "other-user" } : template,
    consumeReceiptEmailRateLimit: async id => limits.push(id),
    consumeSharedEmailQuota: async scope => { limits.push(scope); if (options.limited) throw Error("SHARED_EMAIL_RATE_LIMITED"); },
    createReceiptSend: async send => { if (sends.has(send.id)) throw Object.assign(Error("exists"), { code: 6 }); sends.set(send.id, { ...send }); },
    updateReceiptSend: async (id, update) => sends.set(id, { ...sends.get(id), ...update }),
    logReceiptEmailAudit: async () => {},
  };
  const route = load("../src/app/api/email-flash/send/route.ts", {
    "node:crypto": require("node:crypto"),
    "next/server": { NextResponse: { json: (body, init = {}) => ({ body, status: init.status ?? 200 }) } },
    "@/lib/licensing/verify-auth": { verifyCaller: async () => options.anonymous ? null : user },
    "@/lib/receipt-email/access": { requireReceiptEmailAccess: async () => { if (options.noAccess) throw Error("ACTIVE_SUBSCRIPTION_REQUIRED"); } },
    "@/lib/receipt-email/sender": { getSharedEmailSender: () => identity },
    "@/lib/email-domains/store": { isRecipientSuppressed: async scope => options.suppressed && scope === identity.scope },
    "@/lib/receipt-email/store": store,
    "@/lib/receipt-email/validation": schema,
    "@/lib/receipt-email/render": { renderReceiptEmail: () => "<p>Demo</p>", renderReceiptEmailText: () => "Demo" },
    "@/lib/email-domains/provider": { emailDomainProvider: {
      isConfigured: () => !options.unconfigured,
      sendEmail: async data => { calls.push(data); if (options.rejected) throw Error("secret provider diagnostic"); return { messageId: "provider-1" }; },
    } },
  });
  return { send: body => route.POST({ json: async () => body }), calls, limits, sends };
}

test("shared identity uses the supplied spelling and rejects invalid server settings", () => {
  assert.equal(identity.address, "noreply@officalmail.org");
  assert.equal(identity.displayName, "EazyTool");
  assert.equal(sender({ EMAIL_FLASH_FROM: "" }), null);
  assert.equal(sender({ EMAIL_FLASH_FROM: "a@example.com\r\nBcc: victim@example.com" }), null);
  assert.equal(sender({ EMAIL_FLASH_FROM: " Verified@Example.org " }).address, "verified@example.org");
});
test("an account with no purchased domain sends through the fixed identity", async () => {
  const h = harness(); const r = await h.send(input);
  assert.equal(r.status, 200); assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].from, identity.address); assert.equal(h.calls[0].fromName, "EazyTool");
  assert.equal(h.calls[0].replyTo, identity.address); assert.equal(h.calls[0].to, input.recipientEmail);
  assert.equal(r.body.send.senderScope, identity.scope); assert.equal(r.body.send.domainId, undefined);
  assert.equal(h.limits.length, 2);
});
test("old sender IDs and forged From fields cannot override the shared sender", async () => {
  const h = harness(); await h.send({ ...input, senderIdentityId: "another-users-identity", from: "spoof@bank.test", senderEmail: "spoof@bank.test" });
  assert.equal(h.calls[0].from, identity.address);
});
test("test mail always goes to the authenticated account", async () => {
  const h = harness(); const r = await h.send({ ...input, mode: "test", recipientConsentConfirmed: false });
  assert.equal(r.status, 200); assert.equal(h.calls[0].to, "owner@example.com"); assert.match(h.calls[0].subject, /^\[TEST\]/);
});
test("anonymous, unsubscribed, foreign-design and missing-consent requests cannot send", async () => {
  for (const [options, body, status] of [[{ anonymous: true }, input, 401], [{ noAccess: true }, input, 403], [{ foreign: true }, input, 404], [{}, { ...input, recipientConsentConfirmed: false }, 400]]) {
    const h = harness(options); assert.equal((await h.send(body)).status, status); assert.equal(h.calls.length, 0);
  }
});
test("missing provider config, shared suppression and aggregate limits block delivery", async () => {
  for (const [options, status] of [[{ unconfigured: true }, 503], [{ suppressed: true }, 409], [{ limited: true }, 429]]) {
    const h = harness(options); assert.equal((await h.send(input)).status, status); assert.equal(h.calls.length, 0);
  }
});
test("duplicate sequential and concurrent requests submit only one provider message", async () => {
  const h = harness(); const results = await Promise.all([h.send(input), h.send(input)]);
  for (const r of results) assert.equal(r.status, 200);
  assert.equal((await h.send(input)).status, 200); assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].idempotencyKey, [...h.sends.keys()][0]);
});
test("provider failures are sanitized and a replay never reports success or resends", async () => {
  const h = harness({ rejected: true }); const first = await h.send(input); const second = await h.send(input);
  assert.equal(first.status, 502); assert.equal(second.status, 409); assert.equal(h.calls.length, 1);
  assert.ok(!JSON.stringify(first).includes("secret provider diagnostic")); assert.ok(!JSON.stringify(second).includes("secret provider diagnostic"));
});
test("signed bounce events suppress the shared sender across accounts and retain legacy handling", async () => {
  const scopes = [];
  const route = load("../src/app/api/email-flash/webhook/route.ts", {
    "node:crypto": require("node:crypto"),
    "next/server": { NextResponse: { json: (body, init = {}) => ({ body, status: init.status ?? 200 }) } },
    "@/lib/email-domains/provider": { emailDomainProvider: { verifyWebhook: async () => ({ type: "email.bounced", data: { email_id: "provider-1" } }) } },
    "@/lib/email-domains/store": { claimProviderEvent: async () => true, releaseProviderEvent: async () => {}, recordEmailDomainDelivery: async () => {}, suppressRecipient: async (...args) => scopes.push(args) },
    "@/lib/receipt-email/store": { updateReceiptSendByProviderId: async () => ({ userId: "user-1", recipientEmail: input.recipientEmail, senderScope: identity.scope }) },
  });
  assert.equal((await route.POST({ text: async () => "signed event", headers: new Headers({ "svix-id": "event-1" }) })).status, 200);
  assert.equal(scopes.length, 2); assert.equal(scopes[1][0], identity.scope);
});
test("aggregate quota is durable and invalid limits fail closed", async () => {
  const records = new Map();
  const db = { collection: () => ({ doc: id => ({ id }) }), runTransaction: async work => work({ get: async ref => ({ data: () => records.get(ref.id) }), set: (ref, value) => records.set(ref.id, value) }) };
  const store = env => load("../src/lib/receipt-email/store.ts", { "server-only": {}, "@/lib/licensing/admin-db": { adminDb: db } }, env);
  const valid = store({ EMAIL_FLASH_HOURLY_LIMIT: "2" });
  await valid.consumeSharedEmailQuota(identity.scope); await valid.consumeSharedEmailQuota(identity.scope);
  await assert.rejects(valid.consumeSharedEmailQuota(identity.scope), /SHARED_EMAIL_RATE_LIMITED/);
  for (const limit of ["", "0", "-1", "NaN", "2.5"]) await assert.rejects(store({ EMAIL_FLASH_HOURLY_LIMIT: limit }).consumeSharedEmailQuota(identity.scope), /SHARED_EMAIL_NOT_CONFIGURED/);
});
