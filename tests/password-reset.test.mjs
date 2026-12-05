import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const requireNode = createRequire(import.meta.url);
function load(path, dependencies = {}, overrides = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, Buffer, URL, URLSearchParams, Date, Response, AbortSignal, process: { env: {} }, console: { error() {} },
    require(name) { if (name === "server-only") return {}; if (name.startsWith("node:")) return requireNode(name); if (name in dependencies) return dependencies[name]; throw new Error(name); }, ...overrides,
  });
  return exports;
}
const links = load("../src/lib/auth/password-reset-links.ts");
const template = load("../src/lib/email/password-reset-template.ts", { "@/lib/auth/password-reset-links": links });
const token = "FICTIONAL-one-time-code_123";
const resetUrl = links.buildEazyToolResetLink(`https://demo.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=${token}&continueUrl=https://evil.example/`);
const request = (body, headers = {}) => new Request("https://www.eazytool.app/api/auth/password-reset", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

test("reset links use the canonical EazyTool origin, a fragment, and no attacker-controlled redirects", () => {
  const url = new URL(resetUrl);
  assert.equal(url.origin, "https://www.eazytool.app");
  assert.equal(url.pathname, "/auth/reset-password");
  assert.equal(url.search, "");
  assert.equal(links.readResetCode(url.hash, "?apiKey=attacker&continueUrl=https://evil.example"), token);
  assert.equal(links.readResetCode("", `?mode=resetPassword&oobCode=${token}`), token);
  assert.equal(links.readResetCode(`#mode=verifyEmail&oobCode=${token}`, ""), null);
  assert.equal(links.readResetCode("", ""), null);
  assert.throws(() => links.buildEazyToolResetLink("https://demo.firebaseapp.com/?mode=verifyEmail&oobCode=wrong"));
  assert.equal(links.isAuthRecoveryPath("/auth/reset-password"), true);
  assert.equal(links.isAuthRecoveryPath("/auth/forgot-password"), true);
  assert.equal(links.isAuthRecoveryPath("/pricing"), false);
});

test("auth email sender is always EazyTool and rejects another brand or header injection", () => {
  const env = {};
  const mail = load("../src/lib/email/auth-email.ts", { "./config": { getResendApiKey: () => "fake-test-key" } }, { process: { env } });
  assert.equal(mail.getEazyToolAuthEmailFrom(), "EazyTool <support@eazytool.app>");
  env.EMAIL_FROM_EAZYTOOL = "Old display name <security@auth.eazytool.app>";
  assert.equal(mail.getEazyToolAuthEmailFrom(), "EazyTool <security@auth.eazytool.app>");
  for (const value of ["Skybook <no-reply@skybook.com>", "TrackNova <support@tracknova.app>", "EazyTool <onboarding@resend.dev>", "support@evileazytool.app", "support@eazytool.app\r\nBcc: attacker@example.test"]) {
    env.EMAIL_FROM_EAZYTOOL = value;
    assert.equal(mail.authEmailConfigured(), false);
    assert.throws(() => mail.getEazyToolAuthEmailFrom());
  }
});

test("mail uses confirmed Resend delivery, never a demo log, and does not expose provider errors", async () => {
  const calls = [];
  let fail = false;
  const mail = load("../src/lib/email/auth-email.ts", { "./config": { getResendApiKey: () => "fake-test-key" } }, { fetch: async (url, init) => { calls.push({ url, init }); return fail ? Response.json({ message: `private ${token}` }, { status: 403 }) : Response.json({ id: "test-message-id" }); } });
  const result = await mail.sendEazyToolAuthEmail({ to: "demo@example.test", ...template.renderPasswordResetEmail(resetUrl) });
  assert.equal(result.provider, "resend");
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  assert.equal(JSON.parse(calls[0].init.body).from, "EazyTool <support@eazytool.app>");
  assert.ok(calls[0].init.signal);
  fail = true;
  await assert.rejects(mail.sendEazyToolAuthEmail({ to: "demo@example.test", ...template.renderPasswordResetEmail(resetUrl) }), error => error.message === "AUTH_EMAIL_DELIVERY_FAILED");
  const noKey = load("../src/lib/email/auth-email.ts", { "./config": { getResendApiKey: () => "" } });
  await assert.rejects(noKey.sendEazyToolAuthEmail({ to: "demo@example.test", subject: "test", html: "test", text: "test" }), /AUTH_EMAIL_UNAVAILABLE/);
});

test("templates include clear brand/security instructions and escape the action URL", () => {
  const email = template.renderPasswordResetEmail(resetUrl + '&extra="<danger>');
  assert.equal(email.subject, "Reset your EazyTool password");
  assert.ok(email.text.includes(resetUrl));
  assert.ok(email.html.includes("&quot;&lt;danger&gt;"));
  assert.equal(email.html.includes('extra="<danger>'), false);
  const changed = template.renderPasswordResetEmail();
  assert.equal(changed.subject, "Your EazyTool password was changed");
  assert.equal(changed.html.includes(token), false);
});

function quotaFixture() {
  let now = 1800000000000;
  class Clock extends Date { static now() { return now; } }
  const records = new Map();
  let tail = Promise.resolve();
  const db = { collection: () => ({ doc: id => ({ id }) }), runTransaction(fn) {
    const result = tail.then(() => fn({ get: async ref => ({ data: () => records.get(ref.id) }), set: (ref, value) => records.set(ref.id, value) }));
    tail = result.catch(() => {});
    return result;
  } };
  const quota = load("../src/lib/auth-security/password-reset-limits.ts", { "@/lib/licensing/admin-db": { adminDb: db } }, { Date: Clock, process: { env: { VERCEL: "1" } } });
  return { quota, records, advance: ms => { now += ms; } };
}

test("durable quotas serialize duplicate requests, enforce cooldown/IP limits, and store no raw email/code/IP", async () => {
  const app = quotaFixture();
  const results = await Promise.all([app.quota.consumePasswordResetQuota("demo@example.test", "192.0.2.1", "request"), app.quota.consumePasswordResetQuota("demo@example.test", "192.0.2.1", "request")]);
  assert.equal(results.filter(result => result.allowed).length, 1);
  app.advance(61000);
  assert.equal((await app.quota.consumePasswordResetQuota("demo@example.test", "192.0.2.1", "request")).allowed, true);
  app.advance(61000);
  assert.equal((await app.quota.consumePasswordResetQuota("demo@example.test", "192.0.2.1", "request")).allowed, true);
  app.advance(61000);
  assert.equal((await app.quota.consumePasswordResetQuota("demo@example.test", "192.0.2.1", "request")).reason, "identity");
  for (let index = 0; index < 7; index++) await app.quota.consumePasswordResetQuota(`person-${index}@example.test`, "192.0.2.1", "request");
  assert.equal((await app.quota.consumePasswordResetQuota("another@example.test", "192.0.2.1", "request")).reason, "ip");
  assert.equal(JSON.stringify([...app.records]).includes("example.test"), false);
  assert.equal(JSON.stringify([...app.records]).includes("192.0.2.1"), false);
  assert.equal(app.quota.resetRequestIp(new Request("https://example.test", { headers: { "x-vercel-forwarded-for": "192.0.2.2", "x-forwarded-for": "192.0.2.3" } })), "192.0.2.2");
  app.advance(3600000);
  assert.equal((await app.quota.consumePasswordResetQuota("demo@example.test", "192.0.2.1", "request")).allowed, true);
});

function requestFixture() {
  const jobs = [];
  const sent = [];
  const state = { configured: true, quota: { allowed: true, reason: null, retryAfter: 0 } };
  const route = load("../src/app/api/auth/password-reset/route.ts", {
    "next/server": { after: fn => jobs.push(fn), NextResponse: { json: (body, init) => Response.json(body, init) } },
    "@/lib/auth/password-reset-links": links,
    "@/lib/auth-security/password-reset-limits": { consumePasswordResetQuota: async () => state.quota, resetRequestIp: () => "test-ip" },
    "@/lib/auth-security/password-reset": { passwordResetRequestConfigured: () => state.configured, deliverPasswordReset: async email => sent.push(email) },
  });
  return { route, state, jobs, sent };
}

test("request responses are neutral, account work happens only afterward, and throttled email requests stay neutral", async () => {
  const app = requestFixture();
  const first = await app.route.POST(request({ email: " DEMO@EXAMPLE.TEST " }));
  const unknown = await app.route.POST(request({ email: "unknown@example.test" }));
  assert.equal(first.status, 202);
  assert.equal(first.headers.get("cache-control"), "no-store");
  assert.deepEqual(await first.json(), await unknown.json());
  assert.equal(app.sent.length, 0);
  await app.jobs[0]();
  assert.deepEqual(app.sent, ["demo@example.test"]);
  app.state.quota = { allowed: false, reason: "identity", retryAfter: 60 };
  assert.equal((await app.route.POST(request({ email: "demo@example.test" }))).status, 202);
  assert.equal(app.jobs.length, 2);
  app.state.quota = { allowed: false, reason: "ip", retryAfter: 120 };
  const throttled = await app.route.POST(request({ email: "demo@example.test" }));
  assert.equal(throttled.status, 429);
  assert.equal(throttled.headers.get("retry-after"), "120");
});

test("invalid input, unconfigured delivery and HTML-form posts do not queue messages", async () => {
  const app = requestFixture();
  assert.equal((await app.route.POST(request({ email: "not an email" }))).status, 400);
  assert.equal((await app.route.POST(request({ email: "demo@example.test" }, { "content-type": "text/plain" }))).status, 415);
  app.state.configured = false;
  assert.equal((await app.route.POST(request({ email: "demo@example.test" }))).status, 503);
  assert.equal(app.jobs.length, 0);
});

const backendDeps = (auth, mail = { authEmailConfigured: () => true, sendEazyToolAuthEmail: async () => {} }) => ({
  "@/lib/licensing/admin-db": { adminAuth: auth, isAdminDbConfigured: true }, "@/lib/auth/password-reset-links": links,
  "@/lib/email/auth-email": mail, "@/lib/email/password-reset-template": template,
});
const backendEnv = { NEXT_PUBLIC_FIREBASE_API_KEY: "fake-web-key", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "test-project", FIREBASE_ADMIN_PROJECT_ID: "test-project" };

test("unknown users and delivery failures never reveal email, provider details or reset codes in logs", async () => {
  const logs = [];
  let unknown = true;
  const service = load("../src/lib/auth-security/password-reset.ts", backendDeps({ generatePasswordResetLink: async () => { if (unknown) throw { code: "auth/user-not-found" }; return `https://test.firebaseapp.com/?mode=resetPassword&oobCode=${token}`; } }, { authEmailConfigured: () => true, sendEazyToolAuthEmail: async () => { throw new Error(`provider leaked ${token} demo@example.test`); } }), { process: { env: backendEnv }, console: { error: (...args) => logs.push(args) } });
  await service.deliverPasswordReset("demo@example.test");
  assert.equal(logs.length, 0);
  unknown = false;
  await service.deliverPasswordReset("demo@example.test");
  assert.equal(logs.length, 1);
  assert.equal(JSON.stringify(logs).includes(token), false);
  assert.equal(JSON.stringify(logs).includes("demo@example.test"), false);
});

test("Firebase REST verification sends no new password; confirmation consumes the code once and timeouts are uncertain", async () => {
  const calls = [];
  let consumed = false;
  let timeout = false;
  const service = load("../src/lib/auth-security/password-reset.ts", backendDeps({}), { process: { env: backendEnv }, fetch: async (url, init) => {
    calls.push({ url, init });
    if (timeout) throw new Error("network timeout");
    const body = JSON.parse(init.body);
    if (consumed) return Response.json({ error: { message: "INVALID_OOB_CODE" } }, { status: 400 });
    if (body.newPassword) consumed = true;
    return Response.json({ email: "actual@example.test", requestType: "PASSWORD_RESET" });
  } });
  assert.equal(service.passwordResetRequestConfigured(), true);
  assert.equal(await service.applyFirebasePasswordReset(token), "actual@example.test");
  assert.equal(JSON.parse(calls[0].init.body).newPassword, undefined);
  assert.equal(calls[0].url.includes(token), false);
  assert.equal(await service.applyFirebasePasswordReset(token, "fictional-Password!1"), "actual@example.test");
  await assert.rejects(service.applyFirebasePasswordReset(token, "fictional-Password!2"), error => error.kind === "invalid");
  timeout = true;
  await assert.rejects(service.applyFirebasePasswordReset(token, "fictional-Password!3"), error => error.kind === "uncertain");
});

test("confirmation trusts Firebase's email, clears only that login lockout, and notifies only after success", async () => {
  const cleared = [];
  const notices = [];
  const jobs = [];
  const service = load("../src/lib/auth-security/password-reset.ts", backendDeps({}), { process: { env: backendEnv } });
  let kind = "";
  let schedulingFailure = false;
  const route = load("../src/app/api/auth/password-reset/complete/route.ts", {
    "next/server": { after: fn => { if (schedulingFailure) throw new Error("background scheduling unavailable"); jobs.push(fn); }, NextResponse: { json: (body, init) => Response.json(body, init) } },
    "@/lib/auth/password-reset-links": links,
    "@/lib/auth-security/password-reset-limits": { consumePasswordResetQuota: async () => ({ allowed: true }), resetRequestIp: () => "test-ip" },
    "@/lib/auth-security/password-reset": { ...service, passwordResetBackendConfigured: () => true, applyFirebasePasswordReset: async () => { if (kind) throw new service.ResetActionError(kind); return "actual@example.test"; }, deliverPasswordChangedNotice: async email => notices.push(email) },
    "@/lib/auth-security/login-lockout": { clearLoginFailures: async email => cleared.push(email) },
  });
  assert.equal((await route.POST(request({ action: "verify", code: token }))).status, 200);
  assert.equal(cleared.length, 0);
  assert.equal(jobs.length, 0);
  for (const errorKind of ["weak", "invalid", "uncertain"]) {
    kind = errorKind;
    assert.notEqual((await route.POST(request({ action: "confirm", code: token, password: "fictional-Password!1", email: "attacker@example.test" }))).status, 200);
  }
  assert.equal(jobs.length, 0);
  kind = "";
  const response = await route.POST(request({ action: "confirm", code: token, password: "fictional-Password!1", email: "attacker@example.test" }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { reset: true });
  assert.deepEqual(cleared, ["actual@example.test"]);
  assert.equal(notices.length, 0);
  await jobs[0]();
  assert.deepEqual(notices, ["actual@example.test"]);
  schedulingFailure = true;
  const confirmed = await route.POST(request({ action: "confirm", code: "another-fictional-code", password: "fictional-Password!2" }));
  assert.equal(confirmed.status, 200);
  assert.deepEqual(await confirmed.json(), { reset: true });
});
