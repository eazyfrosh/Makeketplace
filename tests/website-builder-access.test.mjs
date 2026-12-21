import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";

function load(file, deps) {
  const source = readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
  const {outputText} = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
  const exports = {};
  new Function("exports", "require", outputText)(exports, key => {
    assert.ok(key in deps, key);
    return deps[key];
  });
  return exports;
}

function setup() {
  const user = "test-owner", slug = "premium-templates";
  const state = {role:"customer", licenses:[], subscription:null, logs:[]};
  const db = {collection(name) {
    return {
      doc: id => ({
        get: async () => {
          const value = name === "users" && id === user ? {role:state.role} : state.licenses.find(l => l.id === id);
          return {exists: !!value, data: () => value};
        },
        set: async data => state.logs.push(data),
      }),
      where: () => ({get: async () => ({docs:state.licenses.map(data => ({data:()=>data}))})}),
    };
  }};
  const deps = {
    "server-only":{}, "next/server":{NextResponse:Response},
    "@/lib/licensing/admin-db":{adminDb:db,isAdminDbConfigured:true},
    "@/lib/licensing/demo-store":{}, "@/lib/licensing/keys":{generateId:()=>"test-log"},
    "@/lib/licensing/jwt":{verifyAccessToken:async token => ({valid:true, payload:{sub:user,serviceId:slug,licenseId:token}})},
    "@/lib/subscriptions/store":{getSubscriptionForUser:async()=>state.subscription,getPlan:async()=>({includedTools:["*"]})},
    "@/lib/subscriptions/server":{reconcilePendingSubscriptionForUser:async()=>{}},
  };
  deps["@/lib/licensing/store"] = load("lib/licensing/store.ts",deps);
  const {resolveServiceAccess} = load("lib/licensing/service-access.ts",deps);
  const {POST} = load("app/api/licenses/validate/route.ts",deps);
  return {state, user, slug, issue:()=>resolveServiceAccess(user,state.role,slug),
    validate:async token=>(await POST({json:async()=>({token,serviceSlug:slug})})).json()};
}

test("Website Builder re-grants work even if the revoked license sorts first",async()=>{
  const {state,user,slug,issue,validate} = setup();
  state.licenses = ["revoked","active"].map(status=>({id:status,status,userId:user,serviceSlug:slug}));
  const access = await issue();
  assert.equal(access.entitlementId,"active");
  assert.equal((await validate(access.entitlementId)).valid,true);
  assert.equal((await validate("revoked")).valid,false);
});
test("admin handoff checks the live role on each validation",async()=>{
  const {state,issue,validate} = setup();
  state.role="admin";
  const {entitlementId} = await issue();
  assert.equal((await validate(entitlementId)).valid,true);
  state.role="customer";
  assert.equal((await validate(entitlementId)).valid,false);
  assert.equal((await validate("admin:another")).valid,false);
});
test("paid subscriber handoff still requires the current active subscription",async()=>{
  const {state,issue,validate} = setup();
  state.subscription={id:"sub-test",planId:"all-access",status:"active",expiresAt:null};
  const {entitlementId} = await issue();
  assert.equal((await validate(entitlementId)).valid,true);
  state.subscription.status="cancelled";
  assert.equal((await validate(entitlementId)).valid,false);
});
