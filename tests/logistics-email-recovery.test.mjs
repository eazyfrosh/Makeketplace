import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
const require = createRequire(import.meta.url);
function load(file, deps={}, globals={}) {
  const exports={}; runInNewContext(ts.transpileModule(readFileSync(new URL('../'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
    {exports,Date,URL,Request,Response,Buffer,AbortController,AbortSignal,setTimeout,clearTimeout,global:{},console:{error(){},warn(){}},process:{env:{}},require:name=>name==='server-only'?{}:name.startsWith('node:')?require(name):deps[name],...globals}); return exports;
}
const record={id:'logemail_123456789012',userId:'owner',shipmentId:'shipment-demo',eventId:'event-demo',recipientEmail:'recipient@example.test',subject:'Fictional update',status:'pending',createdAt:new Date(Date.now()-40000).toISOString(),lastAttemptAt:new Date(Date.now()-40000).toISOString()};
const payload={from:'TrackNova <tracking@example.test>',to:record.recipientEmail,subject:record.subject,html:'<p>Original</p>',text:'Original',attachments:[]};

function storeFixture(durable) {
  const records=new Map(); let tail=Promise.resolve();
  const snapshot=key=>({exists:records.has(key),data:()=>structuredClone(records.get(key))});
  const db={collection:name=>({doc:id=>({key:`${name}/${id}`,get:async()=>snapshot(`${name}/${id}`)}),where:(field,_operator,value)=>({get:async()=>({docs:[...records].filter(([key,item])=>key.startsWith(name+'/')&&item[field]===value).map(([,item])=>({data:()=>structuredClone(item)}))})})}),runTransaction(fn){
    const job=tail.then(async()=>{const writes=new Map();const result=await fn({get:async ref=>snapshot(ref.key),create:(ref,value)=>{assert.equal(records.has(ref.key),false);writes.set(ref.key,value);},set:(ref,value)=>writes.set(ref.key,value),update:(ref,value)=>writes.set(ref.key,{...records.get(ref.key),...value})});for(const[key,value]of writes)records.set(key,structuredClone(value));return result;});tail=job.catch(()=>{});return job;
  }};
  return load('src/lib/logistics/store.ts',{'@/lib/licensing/admin-db':{adminDb:durable?db:null,isAdminDbConfigured:durable}});
}

for(const durable of [false,true]) test(`${durable?'Firestore':'Memory'}: claims save one immutable payload, retries lease once, terminal acceptance cannot regress`,async()=>{
  const store=storeFixture(durable), original=structuredClone(payload);
  const claims=await Promise.all([store.claimShipmentEmailSend(record,undefined,original),store.claimShipmentEmailSend(record,undefined,{...payload,html:'Changed'})]);
  assert.equal(claims.filter(value=>value==='claimed').length,1);
  original.html='Mutation after save';assert.equal((await store.getShipmentEmailPayload(record.id)).html,payload.html);
  const leases=await Promise.all([store.claimPendingShipmentEmailRetry(record.id),store.claimPendingShipmentEmailRetry(record.id)]);assert.equal(leases.filter(Boolean).length,1);
  await store.updateShipmentEmailNotification({...record,status:'accepted',providerMessageId:'provider-demo'});
  await store.updateShipmentEmailNotification({...record,status:'pending'});
  assert.equal((await store.getShipmentEmailNotification(record.id)).status,'accepted');
  assert.equal(await store.claimPendingShipmentEmailRetry(record.id),false);
  assert.equal((await store.getShipmentEmails(record.shipmentId,record.userId))[0].html,undefined);
});

test('reconciliation route checks ownership before replay and works after the original event was removed',async()=>{
  let caller=null,replayed=0,eventReads=0; const notification={...record};
  const route=load('src/app/api/logistics/shipments/[id]/email/route.ts',{
    'next/server':{NextResponse:Response},zod:require('zod'),'@/lib/licensing/verify-auth':{verifyCaller:async()=>caller},
    '@/lib/logistics/store':{isLogisticsBackendDurable:true,getShipmentById:async()=>({id:record.shipmentId,userId:record.userId}),getShipmentEmailNotification:async()=>notification,getShipmentEmailPayload:async()=>payload,getTrackingEventsForShipment:async()=>{eventReads++;return[];}},
    '@/lib/logistics/email-service':{isShipmentEmailConfigured:()=>true,reconcileShipmentEmail:async original=>{replayed++;return{notification:{...original,status:'accepted'},duplicate:true};}},
    '@/lib/logistics/email-templates':{},'@/lib/logistics/tracking-url':{},
  });
  const req=()=>new Request('https://example.test/email',{method:'POST',body:JSON.stringify({requestId:record.id,reconcile:true})});const params={params:Promise.resolve({id:record.shipmentId})};
  assert.equal((await route.POST(req(),params)).status,401);caller={uid:'stranger'};assert.equal((await route.POST(req(),params)).status,404);assert.equal(replayed,0);
  caller={uid:record.userId};const response=await route.POST(req(),params);assert.equal(response.status,200);assert.equal((await response.json()).notification.status,'accepted');assert.equal(replayed,1);assert.equal(eventReads,0);
});

test('provider REST transport has a deadline, maps inline attachments and does not expose provider secrets',async()=>{
  let status=200,body={id:'provider-demo'},request,deadline;
  const controller=new AbortController();
  const service=load('src/lib/email/send.ts',{'@/lib/email/config':{getResendApiKey:()=> 'FICTIONAL_SECRET',getEazyToolEmailFrom:()=>payload.from}},
    {AbortSignal:{timeout:ms=>{deadline=ms;return controller.signal;}},fetch:async(url,init)=>{request={url,...init};return Response.json(body,{status});}});
  const result=await service.sendEmail({...payload,idempotencyKey:record.id,attachments:[{path:'https://example.test/logo.png',contentId:'logo',contentType:'image/png',filename:'logo.png'}]});
  assert.equal(result.id,'provider-demo');assert.equal(deadline,12000);assert.equal(request.signal,controller.signal);assert.equal(request.headers['Idempotency-Key'],record.id);assert.equal(JSON.parse(request.body).attachments[0].content_id,'logo');
  status=403;body={name:'restricted_api_key',message:'PRIVATE_PROVIDER_DIAGNOSTIC'};
  await assert.rejects(service.sendEmail(payload),error=>error instanceof service.EmailProviderRejectedError&&error.code==='restricted_api_key'&&!error.message.includes('PRIVATE_'));
  status=500;await assert.rejects(service.sendEmail(payload),error=>!(error instanceof service.EmailProviderRejectedError));
  status=409;await assert.rejects(service.sendEmail(payload),error=>!(error instanceof service.EmailProviderRejectedError));
});

test('email client releases hung auth, send, and history calls without generating a new request ID',async()=>{
  const timers=new Set(),requests=[];let hangAuth=true;
  const client=load('src/lib/logistics/client.ts',{'@/lib/licensing/client-auth':{getAuthHeaders:async()=>hangAuth?new Promise(()=>{}):{}},'@/lib/logistics/client-image':{}},{
    setTimeout:fn=>{timers.add(fn);return fn;},clearTimeout:id=>timers.delete(id),fetch:async(url,init)=>{requests.push({url,init});return new Promise(()=>{});},
  });
  const first=client.sendShipmentStatusEmail(record.shipmentId,{requestId:record.id});const rejected=assert.rejects(first,/timed out/);[...timers].forEach(fn=>fn());await rejected;assert.equal(requests.length,0);
  hangAuth=false;const second=client.sendShipmentStatusEmail(record.shipmentId,{requestId:record.id});for(let attempt=0;attempt<5&&!requests.length;attempt++)await Promise.resolve();const rejectedSecond=assert.rejects(second,/timed out/);[...timers].forEach(fn=>fn());await rejectedSecond;assert.equal(JSON.parse(requests[0].init.body).requestId,record.id);
  const history=client.getShipmentEmailNotifications(record.shipmentId);const rejectedHistory=assert.rejects(history,/timed out/);[...timers].forEach(fn=>fn());await rejectedHistory;assert.equal(timers.size,0);
});
