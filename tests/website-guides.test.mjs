import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

function load(path, deps = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports, require: name => { if (name in deps) return deps[name]; throw Error(`Unexpected dependency: ${name}`); } });
  return exports;
}
const { websiteGuides, getWebsiteGuide, guideForPath, searchWebsiteGuides } = load("../src/lib/guides/catalog.ts");
const { services } = load("../src/lib/data/services.ts");

test("every listed service has its own useful multi-step guide", () => {
  for (const service of services) {
    const guide = websiteGuides.find(guide => guide.serviceSlug === service.slug);
    assert.ok(guide, `Missing guide for ${service.slug}`);
    assert.equal(guideForPath(`/services/${service.slug}`).id, guide.id);
    assert.ok(guide.steps.length >= (service.comingSoon ? 2 : 4));
  }
});
test("guide identifiers, step copy and internal navigation targets are valid", () => {
  const ids = new Set();
  const app = new URL("../src/app/", import.meta.url);
  const routes = readdirSync(app, { recursive: true }).filter(path => /(?:^|[\\/])page\.tsx$/.test(path)).map(path => {
    const route = path.replaceAll("\\", "/").replace(/(?:^|\/)\([^/]+\)/g, "").replace(/\/?page\.tsx$/, "");
    return new RegExp(`^/${route.replace(/\[[^/]+\]/g, "[^/]+").replace(/^\//, "")}/?$`);
  });
  for (const guide of websiteGuides) {
    assert.match(guide.id, /^[a-z0-9-]+$/); assert.ok(!ids.has(guide.id)); ids.add(guide.id);
    assert.ok(guide.title.length > 5 && guide.description.length > 20);
    for (const step of guide.steps) {
      assert.ok(step.title && step.body.length >= 40, `${guide.id}: empty instruction`);
      if (step.action) {
        const href = step.action.href;
        assert.match(href, /^\/(?!\/)/); assert.ok(!href.startsWith("/api/"));
        assert.ok(routes.some(route => route.test(href.split(/[?#]/)[0])), `Missing target: ${href}`);
      }
    }
  }
});
test("specific pages override general dashboard and service guides", () => {
  for (const [path, id] of [["/dashboard", "getting-started"], ["/dashboard/domains/sample.test", "domains"], ["/dashboard/billing", "subscription"], ["/dashboard/profile", "profile"], ["/dashboard/affiliate", "affiliate"], ["/platform/logistics-platform/shipments/example-id/edit", "logistics-platform"], ["/platform/banking-platform/transactions", "banking-platform"], ["/platform/email-flash", "email-designer"], ["/support-templates/sample/editor", "support-website-templates"], ["/wallet/transactions/reference", "wallet"]]) assert.equal(guideForPath(path)?.id, id, path);
  assert.equal(guideForPath("/platform/banking-platform-other"), undefined);
});
test("shared documents, admin routes and the guide center do not get a workspace instruction bar", () => {
  for (const path of ["/admin", "/admin/domains", "/api/data", "/s/example", "/v/sample", "/access/token", "/verify-boarding-pass/sample", "/help", "/help/email-designer"]) assert.equal(guideForPath(path), undefined, path);
});
test("guide search is case-insensitive, handles spaces, and can match tasks inside instructions", () => {
  assert.equal(searchWebsiteGuides(" ").length, websiteGuides.length);
  assert.ok(searchWebsiteGuides("  WALLET  funds ").some(guide => guide.id === "wallet"));
  assert.ok(searchWebsiteGuides("Layover").some(guide => guide.id === "airline-booking-platform"));
  assert.equal(searchWebsiteGuides("zzzz-no-such-task").length, 0);
  assert.equal(getWebsiteGuide("nonexistent"), undefined);
});
test("instructions preserve important payment, simulation and service-availability distinctions", () => {
  const text = id => JSON.stringify(getWebsiteGuide(id));
  assert.match(text("sms-messaging"), /Coming soon/);
  assert.ok(!getWebsiteGuide("sms-messaging").steps.some(step => step.action?.href === "/sms"));
  assert.match(text("email-designer"), /shared sender/);
  assert.match(text("email-designer"), /do not need to buy a domain/);
  assert.match(text("banking-platform"), /not real deposits/);
  assert.match(text("receipt-generator"), /not proof of a real payment/);
  assert.match(text("airline-booking-platform"), /does not issue an airline ticket/);
  assert.match(text("subscription"), /before making another payment/);
});

test("guide visibility remains active until every open guide closes and cleanup is idempotent", () => {
  const state = load("../src/components/guides/guide-dialog-state.ts", { react: { useSyncExternalStore: (_subscribe, snapshot) => snapshot() } });
  assert.equal(state.useGuideDialogOpen(), false);
  const closeFirst = state.registerGuideDialog(); const closeSecond = state.registerGuideDialog();
  assert.equal(state.useGuideDialogOpen(), true);
  closeFirst(); closeFirst(); assert.equal(state.useGuideDialogOpen(), true);
  closeSecond(); assert.equal(state.useGuideDialogOpen(), false);
});
