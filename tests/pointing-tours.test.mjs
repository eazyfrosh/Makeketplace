import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

function load(file, deps = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require: name => { if (name in deps) return deps[name]; throw Error(`Unexpected ${name}`); } });
  return exports;
}
const services = load("../src/lib/data/services.ts");
const guides = load("../src/lib/guides/catalog.ts");
const { getPointingTour } = load("../src/lib/guides/tours.ts", { "@/lib/data/services": services, "@/lib/guides/catalog": guides });
const { placeTourBubble } = load("../src/lib/guides/tour-layout.ts");

test("every service detail page offers a pointing tour tied to its real written guide", () => {
  for (const service of services.services) {
    const tour = getPointingTour(`/services/${service.slug}`);
    assert.ok(tour, service.slug); assert.equal(tour.guideId, service.slug);
    assert.ok(tour.steps.length >= 2);
    for (const step of tour.steps) assert.ok(step.title && step.body && step.targets.length);
    if (service.comingSoon) assert.ok(!tour.steps.some(step => step.targets.some(target => /service-open/.test(target))));
  }
});
test("service workspaces and account workflows point to page-specific controls", () => {
  for (const path of ["/", "/dashboard", "/services", "/pricing", "/wallet", "/domains", "/auth/login", "/auth/signup", "/auth/forgot-password", "/platform/email-designer", "/platform/ai-automation", "/platform/qr-code-generator", "/platform/banking-platform", "/platform/banking-platform/settings", "/platform/banking-platform/transactions", "/platform/logistics-platform", "/platform/logistics-platform/shipments/new", "/platform/airline-booking-platform", "/platform/airline-booking-platform/booking/passengers", "/support-templates", "/support-templates/demo/editor", "/track-shipment", "/dashboard/affiliate", "/dashboard/support", "/help", "/contact"]) {
    const tour = getPointingTour(path); assert.ok(tour, path); assert.ok(guides.getWebsiteGuide(tour.guideId), path);
  }
  assert.equal(getPointingTour("/platform/banking-platform/settings").id, "banking-settings");
  assert.equal(getPointingTour("/support-templates/demo/editor").id, "support-editor");
  assert.equal(getPointingTour("/admin"), undefined); assert.equal(getPointingTour("/v/private-token"), undefined);
});
test("tour anchor names correspond to actual markup, including responsive controls", () => {
  const root = new URL("../src/", import.meta.url);
  const files = readdirSync(root, { recursive: true }).filter(file => /\.tsx$/.test(file));
  const markup = files.map(file => readFileSync(new URL(file.replaceAll("\\", "/"), root), "utf8")).join("\n");
  const dynamic = new Set(["billing-option-monthly", "billing-option-six_months", "billing-option-yearly", "email-edit-tab", "email-preview-tab", "email-send-tab", "flight-date"]);
  for (const path of ["/", "/services", "/services/banking-platform", "/services/premium-templates", "/pricing", "/wallet", "/domains", "/platform/email-designer", "/platform/ai-automation", "/platform/qr-code-generator", "/platform/logistics-platform", "/platform/logistics-platform/shipments/demo", "/platform/banking-platform", "/platform/airline-booking-platform", "/platform/airline-booking-platform/trips/demo", "/support-templates/demo/editor", "/dashboard/affiliate"]) {
    for (const step of getPointingTour(path).steps) for (const target of step.targets) {
      const id = target.match(/^\[data-tour="([^"]+)"\]/)?.[1];
      if (!id || id.startsWith("email-field-") || dynamic.has(id)) continue;
      assert.ok(markup.includes(`data-tour="${id}"`) || markup.includes(`"${id}"`), `${path}: missing ${id}`);
    }
  }
});
test("bubble and spotlight stay within phone, desktop and keyboard viewport bounds", () => {
  for (const width of [320, 360, 390, 768, 1440]) for (const height of [200, 390, 900]) for (const top of [0, 120]) {
    const view = { width, height, top, left: 0 };
    for (const rect of [null, { x: 10, y: top + 20, width: 220, height: 48 }, { x: width - 110, y: top + height - 60, width: 100, height: 45 }, { x: -30, y: top - 100, width: width + 80, height: height + 250 }]) {
      const layout = placeTourBubble(rect, view, 370);
      assert.ok(layout.x >= 12 && layout.x + layout.width <= width - 12 + 0.01);
      assert.ok(layout.y >= top + 12 && layout.y + Math.min(370, layout.maxHeight) <= top + height - 12 + 0.01);
      if (layout.highlight) {
        assert.ok(layout.highlight.x >= 0 && layout.highlight.x + layout.highlight.width <= width);
        assert.ok(layout.highlight.y >= top && layout.highlight.y + layout.highlight.height <= top + height);
        assert.ok(layout.arrow.toX >= layout.highlight.x && layout.arrow.toX <= layout.highlight.x + layout.highlight.width);
      } else assert.equal(layout.arrow, null);
    }
  }
});
test("bubble chooses a readable side of the highlighted control", () => {
  assert.equal(placeTourBubble({ x: 100, y: 80, width: 180, height: 40 }, { width: 390, height: 900 }, 260).placement, "bottom");
  assert.equal(placeTourBubble({ x: 100, y: 800, width: 180, height: 40 }, { width: 390, height: 900 }, 260).placement, "top");
  assert.equal(placeTourBubble({ x: 20, y: 20, width: 200, height: 850 }, { width: 1440, height: 900 }, 300).placement, "side");
  assert.equal(placeTourBubble({ x: 100, y: 420, width: 180, height: 40 }, { width: 390, height: 900 }, 260, true).placement, "top");
});
test("tour engine cannot read fields, submit forms, send API requests or click controls for the user", () => {
  const source = readFileSync(new URL("../src/components/guides/pointing-tour-provider.tsx", import.meta.url), "utf8");
  for (const pattern of [/\.click\(/, /requestSubmit\(/, /\.submit\(/, /\bfetch\(/, /\.value\b/, /\.textContent\b/, /\.innerHTML\b/]) assert.ok(!pattern.test(source), String(pattern));
  assert.match(source, /Escape/); assert.match(source, /observer\.disconnect/); assert.match(source, /clearInterval/);
});
