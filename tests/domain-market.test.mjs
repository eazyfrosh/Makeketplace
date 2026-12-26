import { test } from "node:test";
import assert from "node:assert/strict";
import {load} from "./domain-fixtures.mjs";
const {parseSearch} = load("lib/domains/search-input");
test("exact names, multiple extensions and invalid inputs", () => {
  for (const ext of [".com",".org",".ng",".com.ng",".dev",".co.uk"]) assert.deepEqual(parseSearch("HiJii"+ext).requested,[ext]);
  assert.deepEqual(parseSearch("hi",[".com",".com",".net"]).requested,[".com",".net"]);
  for(const name of ["hi ji","hi..com","-hi","foo-.com","a/abc", "x".repeat(64)]) assert.equal(parseSearch(name),null);
});

const {DomainProviderError} = load("lib/domains/provider");
const make = callback => load("lib/domains/domainnameapi-provider", {
  "@/lib/domains/provider": {DomainProviderError},
  "@/lib/domains/connector-client": {isDomainConnectorConfigured:()=>true,signedConnectorRequest:callback}
}).domainNameApiProvider;
const domain = "example.com";
const reply = status => ({providerStatus:200,body:{success:true,info:{domainName:domain, status, price:11.25, currency:"USD",period:1,isPremium:false,isDocumentRequired:false}}});
test("documented lookup states and quote",async()=>{
  const service=make(async (_,payload)=>{assert.equal(payload.operation,"search");assert.deepEqual(payload.body,{domainName:domain});return reply("AVAILABLE")});
  const result = await service.searchAvailability(domain);
  assert.equal(result.available,true);
  assert.equal(result.providerPriceMinor,1125);
  assert.equal((await make(()=>reply("NOTAVAILABLE")).searchAvailability(domain)).available,false);
  for(const state of ["UNSUPPORTEDTLD","INVALIDDOMAINNAME","NONE","ERROR","true"]) await assert.rejects(make(()=>reply(state)).searchAvailability(domain));
  const different=reply("AVAILABLE"); different.body.info.domainName="other.com";
  await assert.rejects(make(()=>different).searchAvailability(domain));
});
test("network and registry retries are bounded, auth failures stop immediately",async()=>{
  for(const failure of [401,403,429,503,408,0]){
    let calls=0;
    const service=make(()=>{calls++;if(!failure)throw new DomainProviderError("PROVIDER_UNREACHABLE","timeout");return {providerStatus:failure,body:{success:false}}});
    await assert.rejects(service.searchAvailability(domain));
    assert.equal(calls,[401,403].includes(failure)?1:2);
  }
  let attempts=0;
  assert.equal((await make(()=>reply(++attempts===1?"ERROR":"AVAILABLE")).searchAvailability(domain)).available,true);
  assert.equal(attempts,2);
});
test("never assume a standard quote for a premium, document or multi-year name",async()=>{
  for(const change of [{isPremium:true},{isDocumentRequired:true},{period:2},{price:0}]){
    const data=reply("AVAILABLE");Object.assign(data.body.info,change);
    assert.equal((await make(()=>data).searchAvailability(domain)).providerPriceMinor,undefined);
  }
});
test("registration requires confirmed active status and never retries a write",async()=>{
  for(const status of ["Active","WaitingForRegistration","WaitingForDocument",null]){
    let calls=0;
    const service=make(()=>{calls++;return {providerStatus:200,body:status?{success:true,status,domainId:"example",expirationDate:"2030-01-01"}:null}});
    const result=service.registerDomain({domain,registrant:{name:"Test Person"},years:1});
    if(status==="Active") assert.equal((await result).status,status);
    else await assert.rejects(result,{code:"PROVIDER_OUTCOME_UNKNOWN"});
    assert.equal(calls,1);
  }
});
test("fixed and percentage minimum profits, missing renewal and invalid quote",()=>{
  const {assertProfitable}=load("lib/domain-pricing",{"@/lib/licensing/admin-db":{}});
  const price={registrationPriceMinor:12000,renewalPriceMinor:13000,minimumProfitMinor:1000};
  const quote={currency:"NGN",amountMinor:10000,years:1};
  assertProfitable(price,quote);
  assert.throws(()=>assertProfitable({...price,markupPercent:10},quote));
  assert.throws(()=>assertProfitable({...price,renewalPriceMinor:0},quote));
  assert.throws(()=>assertProfitable(price,{...quote,amountMinor:0}));
});
test("renewal requires a later registry expiry and no duplicate writes",async()=>{
  for(const expiry of ["2030-01-01","2029-01-01",null]){
    let calls=0;
    const service=make((_,payload)=>{calls++;assert.equal(payload.operation,"renew");return {providerStatus:200,body:{success:true,domainId:"example",status:"Active",expirationDate:expiry}}});
    const result=service.renewDomain({domain,years:1,currentExpiration:"2029-01-01"});
    if(expiry==="2030-01-01") assert.equal((await result).expiresAt,expiry);
    else await assert.rejects(result,{code:"PROVIDER_OUTCOME_UNKNOWN"});
    assert.equal(calls,1);
  }
});
test("concurrent callbacks claim a registration once, review and refunded orders cannot replay",async()=>{
  const store=load("lib/domains/store",{"@/lib/licensing/admin-db":{}});
  const order={id:"test",userId:"test-user",registrationStatus:"payment_pending"};
  await store.saveDomainOrder(order);
  const claim=()=>store.claimDomainRegistration(order.id,order.userId);
  assert.deepEqual(await Promise.all([claim(),claim()]),[true,false]);
  for(const status of ["needs_review","failed","registered"]){
    await store.saveDomainOrder({...order,registrationStatus:status});
    assert.equal(await claim(),false);
  }
  await assert.rejects(store.claimDomainRegistration(order.id,"another-user"));
});
test("Paystack callback verifies identity, order, amount, currency and payment before registration",async()=>{
  const order={id:"id",domain,userId:"customer",registrant:{},registrarTermsAcceptedAt:"date",amountCents:5000,currency:"NGN"};
  const good={reference:"ref",status:"success",amount:5000,currency:"NGN",metadata:{purpose:"domain_registration",userId:"customer",domain,orderId:"id"}};
  let registrations=0;
  let payment;
  const route=load("app/api/domains/checkout/verify/route",{
    "next/server":{NextResponse:Response},
    "@/lib/licensing/verify-auth":{verifyCaller:()=>({uid:"customer"})},
    "@/lib/domains/registry":{areNewDomainPurchasesEnabled:()=>true},
    "@/lib/domains/store":{getDomainOrderByReference:()=>order},
    "@/lib/domains/service":{registerPaidDomain:()=>{registrations++;return {registrationStatus:"registered"}}},
    fetch:async()=>Response.json({data:payment})
  });
  const verify=()=>route.POST({json:async()=>({reference:"ref"})});
  for(const change of [{status:"failed"},{amount:1},{reference:"bad"},{currency:"USD"},{metadata:{...good.metadata,orderId:"wrong"}}]){
    payment={...good,...change};
    assert.equal((await verify()).status,402);
  }
  assert.equal(registrations,0);
  payment=good;
  assert.equal((await verify()).status,200);
  assert.equal(registrations,1);
});
