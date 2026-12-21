import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Premium Template catalog includes the workspace-ready NovaBank Dashboard", () => {
  const catalog = read("src/components/premium-templates/premium-template-catalog.tsx");
  assert.match(catalog, /id: "novabank-dashboard"/);
  assert.match(catalog, /name: "NovaBank Dashboard"/);
  assert.match(catalog, /https:\/\/novabank-dashboard\.vercel\.app/);
  assert.match(catalog, /novabank-dashboard[\s\S]*workspaceReady: true/);
  assert.match(catalog, /Generate \/ Open Admin/);
});

test("NovaBank template access remains subscription-gated and uses trusted SSO", () => {
  const route = read("src/app/api/licenses/issue-access-token/route.ts");
  assert.match(route, /premiumTemplateIds/);
  assert.match(route, /novabank-dashboard/);
  assert.match(route, /NOVABANK_TEMPLATE_APP_ORIGIN/);
  assert.match(route, /novabank-dashboard"\) \{[\s\S]*\/api\/eazytools\/sso/);
  assert.match(route, /accessUrl\.searchParams\.set\("token", token\)/);
  assert.match(route, /await resolveServiceAccess\(caller.uid, caller.role, serviceSlug\)/);
  assert.match(route, /if \(!access.allowed \|\| !access.entitlementId\).*403/);
  assert.match(read("src/lib/licensing/service-access.ts"), /getSubscriptionForUser/);
});

import ts from "typescript";
import jsx from "react/jsx-runtime";

// Render the real catalog with isolated hook state, navigation and controlled time.
function catalog() {
  const state = [], listeners = new Map(), redirects = [];
  let index = 0, timer;
  const win = {
    open: (...args) => redirects.push(args),
    location: { assign: url => redirects.push(url) },
    addEventListener: (name, fn) => listeners.set(name, fn),
    setTimeout: fn => { timer = fn; return 1; },
    clearTimeout: () => { timer = undefined; },
  };
  const api = {
    flushSync: callback => callback(),
    auth: { authStateReady: async () => {} },
    getAuthHeaders: async () => ({ Authorization: "test" }),
    trackServiceUsage() {},
    fetch: async () => Response.json({redirectUrl:"https://example.test/editor"}),
  };
  const hooks = {
    useState(initial) {
      const i = index++;
      if (!(i in state)) state[i] = initial;
      return [state[i], value => { state[i] = value; }];
    },
    useRef(initial) { return state[index++] ??= {current:initial}; },
    useEffect(fn) { if (!listeners.size) fn(); },
  };
  const {outputText} = ts.transpileModule(read("src/components/premium-templates/premium-template-catalog.tsx"), {
    compilerOptions: {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.ReactJSX},
  });
  const mod = {};
  new Function("exports","require","window","fetch",outputText)(mod,
    name => name === "react" ? hooks : name === "react/jsx-runtime" ? jsx : api, win, (...args) => api.fetch(...args));
  function render() {
    index = 0;
    const nodes = [];
    function walk(node) {
      if (Array.isArray(node)) node.forEach(walk);
      else if (node?.props) { nodes.push(node.props); walk(node.props.children); }
    }
    walk(mod.PremiumTemplateCatalog());
    return { fallback:nodes.find(n => n.children?.[0]?.trim?.() === "Open editor in new tab"), editor:nodes.find(n => n["data-tour"] === "template-editor"), alert:nodes.find(n => n.role === "alert") };
  }
  return { api, render, redirects, expire: () => timer(), restore: () => listeners.get("pageshow")({persisted:true}) };
}

test("returning to the catalog unlocks the editor and suppresses double clicks", async () => {
  const c = catalog(), button = c.render().editor;
  await Promise.all([button.onClick(), button.onClick()]);
  assert.deepEqual(c.redirects, ["https://example.test/editor"]);
  c.restore();
  assert.equal(c.render().editor.disabled, false);
});
test("slow authentication unlocks retry and a late result cannot redirect", async () => {
  const c = catalog();
  let release;
  c.api.auth.authStateReady = () => new Promise(resolve => { release = resolve; });
  const first = c.render().editor.onClick();
  c.expire();
  assert.equal(c.render().editor.disabled, false);
  assert.ok(c.render().alert);
  release(); await first;
  assert.deepEqual(c.redirects, []);
});
test("a stalled access request is aborted and the editor can be retried", async () => {
  const c = catalog(), original = c.api.fetch;
  c.api.fetch = (_, opts) => new Promise((_, reject) => opts.signal.addEventListener("abort", () => reject(Error())));
  const first = c.render().editor.onClick();
  await new Promise(resolve => setImmediate(resolve));
  c.expire(); await first;
  assert.equal(c.render().editor.disabled, false);
  c.api.fetch = original;
  await c.render().editor.onClick();
  assert.equal(c.redirects.length, 1);
});

test("successful access unlocks Editor and offers a direct user gesture if navigation stalls", async () => {
  const c = catalog();
  await c.render().editor.onClick();
  const {editor, fallback} = c.render();
  assert.equal(editor.disabled, false);
  fallback.onClick();
  assert.deepEqual(c.redirects[1], ["https://example.test/editor", "_blank", "noopener,noreferrer"]);
  c.expire();
  assert.equal(c.render().fallback, undefined);
  fallback.onClick();
  assert.equal(c.redirects.length, 2);
});
test("no launch option is exposed after access denial or account switch", async () => {
  const c = catalog();
  await c.render().editor.onClick();
  c.api.auth.currentUser = {uid:"other"};
  c.render().fallback.onClick();
  assert.equal(c.redirects.length, 1);
  c.api.fetch = async () => Response.json({error:"Access denied"}, {status:403});
  await c.render().editor.onClick();
  assert.equal(c.render().fallback, undefined);
  assert.ok(c.render().alert);
});
