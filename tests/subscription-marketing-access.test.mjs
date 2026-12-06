import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

function load(path, deps = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, Date, require(name) { if (name in deps) return deps[name]; throw Error(`Unexpected dependency: ${name}`); } });
  return exports;
}
const presentation = load("../src/lib/subscriptions/presentation.ts");
const { subscriptionAccessStatus, includesSubscriptionTool, subscriptionServiceHref } = presentation;
const plan = { id: "all-access", name: "All Access", includedTools: ["*"] };
const active = { id: "sub_1", userId: "member-1", planId: plan.id, status: "active", expiresAt: "2099-12-01T00:00:00.000Z" };

test("monthly, six-month and yearly active members are recognized and can open included tools", () => {
  for (const billingCycle of ["monthly", "six_months", "yearly"]) {
    const status = subscriptionAccessStatus({ ...active, billingCycle }, plan, "customer");
    assert.equal(status.isSubscribed, true);
    for (const slug of ["banking-platform", "email-designer", "premium-templates"]) assert.equal(includesSubscriptionTool(status, slug), true);
  }
});
test("non-renewing paid access stays available until expiry", () => {
  assert.equal(subscriptionAccessStatus({ ...active, status: "non_renewing" }, plan, "customer").isSubscribed, true);
  assert.equal(subscriptionAccessStatus({ ...active, status: "non_renewing", expiresAt: "2000-01-01" }, plan, "customer").isSubscribed, false);
});
test("free, pending payment, failed, expired and invalid expiry never display an active subscription", () => {
  for (const status of ["free", "past_due", "cancelled", "expired", "pending"]) assert.equal(subscriptionAccessStatus({ ...active, status }, plan, "customer").isSubscribed, false);
  for (const expiresAt of ["2000-01-01", "not-a-date"]) assert.equal(subscriptionAccessStatus({ ...active, expiresAt }, plan, "customer").isSubscribed, false);
  assert.equal(subscriptionAccessStatus(null, plan, "customer").isSubscribed, false);
  assert.equal(subscriptionAccessStatus(active, null, "customer").isSubscribed, false);
});
test("only included tools open directly; administrator access is not called a subscription", () => {
  const status = subscriptionAccessStatus(active, { ...plan, includedTools: ["email-designer"] }, "customer");
  assert.equal(includesSubscriptionTool(status, "email-designer"), true);
  assert.equal(includesSubscriptionTool(status, "banking-platform"), false);
  const admin = subscriptionAccessStatus(null, null, "admin");
  assert.equal(admin.isSubscribed, false); assert.equal(includesSubscriptionTool(admin, "banking-platform"), true);
  assert.equal(includesSubscriptionTool({ ...status, expiresAt: "2000-01-01" }, "email-designer"), false);
});
test("Website Builder opens its existing protected catalog and never exposes a raw external SSO destination", () => {
  assert.equal(subscriptionServiceHref({ slug: "premium-templates", accessUrl: "https://example.test/api/sso" }), "/services/premium-templates#templates");
  assert.equal(subscriptionServiceHref({ slug: "receipt-generator", accessUrl: "/platform/ai-automation" }), "/platform/ai-automation");
  assert.equal(subscriptionServiceHref({ slug: "external", accessUrl: "//other.test" }), "/services/external");
});

function statusRoute(options = {}) {
  let reconciled = 0;
  const lookups = [];
  const route = load("../src/app/api/subscriptions/status/route.ts", {
    "next/server": { NextResponse: { json: (body, init = {}) => ({ body, status: init.status ?? 200, headers: init.headers }) } },
    "@/lib/licensing/verify-auth": { verifyCaller: async () => options.anonymous ? null : ({ uid: "member-1", role: options.role ?? "customer" }) },
    "@/lib/subscriptions/store": { getSubscriptionForUser: async uid => { lookups.push(uid); if (options.failed) throw Error("private database diagnostic"); return options.inactive ? reconciled && options.recover ? active : null : active; }, getPlan: async () => plan },
    "@/lib/subscriptions/server": { reconcilePendingSubscriptionForUser: async uid => { assert.equal(uid, "member-1"); reconciled++; } },
    "@/lib/subscriptions/presentation": presentation,
  });
  return { get: () => route.GET({ url: "https://test/api/subscriptions/status?userId=other-user" }), lookups, reconciled: () => reconciled };
}
test("status endpoint uses the signed-in owner and returns only private, non-cacheable access metadata", async () => {
  const h = statusRoute(); const result = await h.get();
  assert.equal(result.status, 200); assert.deepEqual(h.lookups, ["member-1"]);
  assert.equal(result.body.isSubscribed, true); assert.equal(h.reconciled(), 0);
  assert.equal(result.headers["Cache-Control"], "private, no-store");
  assert.deepEqual(Object.keys(result.body).sort(), ["expiresAt", "includedTools", "isAdmin", "isSubscribed", "planName"].sort());
});
test("signed-out users cannot query status and backend failures never report free access", async () => {
  const anonymous = await statusRoute({ anonymous: true }).get();
  assert.equal(anonymous.status, 401);
  const failed = await statusRoute({ failed: true }).get();
  assert.equal(failed.status, 503); assert.equal(failed.body.isSubscribed, undefined);
  assert.ok(!JSON.stringify(failed).includes("private database diagnostic"));
});
test("confirmed pending-payment recovery is re-read before reporting subscription status", async () => {
  const h = statusRoute({ inactive: true, recover: true }); const r = await h.get();
  assert.equal(r.body.isSubscribed, true); assert.equal(h.reconciled(), 1); assert.equal(h.lookups.length, 2);
  assert.equal((await statusRoute({ inactive: true }).get()).body.isSubscribed, false);
});
