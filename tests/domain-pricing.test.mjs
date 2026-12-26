import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./domain-fixtures.mjs";

test("default registration and renewal prices use the current marketplace kobo amounts", async () => {
  const pricing = load("lib/domain-pricing", {"@/lib/licensing/admin-db":{}});
  for (const [suffix, registration, renewal] of [
    [".com",2700000,3000000], [".org",2700000,3700000], [".net",3700000,3700000],
    [".co",4700000,8000000], [".info",2100000,6100000], [".uk",2900000,2900000]
  ]) {
    assert.equal(await pricing.calculateDomainPrice(suffix),registration);
    assert.equal((await pricing.getDomainPricing(suffix)).renewalPriceMinor,renewal);
  }
  for(const suffix of [".app",".io",".ai",".ng",".com.ng"]) await assert.rejects(pricing.calculateDomainPrice(suffix));
});

test("saved extension pricing overrides defaults and disabled extensions fail closed",async()=>{
  const adminDb={collection:()=>({doc:key=>({get:async()=>({exists:true,data:()=>({enabled:key==="com",registrationPriceMinor:1234567,renewalPriceMinor:2345678})})})})};
  const pricing=load("lib/domain-pricing",{"@/lib/licensing/admin-db":{adminDb}});
  assert.equal(await pricing.calculateDomainPrice("COM"),1234567);
  assert.equal((await pricing.getDomainPricing(".com")).renewalPriceMinor,2345678);
  await assert.rejects(pricing.calculateDomainPrice(".net"));
});
