import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
const base=process.env.EAZYTOOL_TEST_URL??'http://127.0.0.1:3112';
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const output=path.resolve('../output/logistics-email-recovery');await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 for(const width of [390,1440]){
  const contact={name:'Fictional Recipient',email:'recipient@example.test',city:'Prague',country:'Czech Republic',address:'Example street',postalCode:'10000',phone:'0000000000'};
  const shipment={id:'shipment-demo',userId:'demo-owner',trackingNumber:'FDX-DEMO-2048',shipmentNumber:'SHP-DEMO',carrierCode:'FEDEX',status:'pending',serviceType:'standard',sender:{...contact,name:'Fictional Sender',email:'sender@example.test',city:'Florida',country:'United States'},receiver:{...contact},package:{weightKg:1,lengthCm:10,widthCm:10,heightCm:10,packageType:'box',description:'Fictional contents'},estimatedDeliveryDate:'2026-12-24T12:00:00Z',shippingCost:25,insured:false,attachments:[],createdAt:'2026-12-01T10:00:00Z',updatedAt:'2026-12-17T10:00:00Z'};
  const event={id:'event-demo',shipmentId:shipment.id,status:'pending',location:'Florida, United States',description:'Original fictional shipment update',timestamp:shipment.updatedAt};
  let mode='rate-limit',notification=null,historyUnavailable=false;const posts=[],unexpected=[],errors=[];
  const context=await browser.newContext({viewport:{width,height:1000}});
  await context.addInitScript(()=>{
   if(window!==window.top)return;
   const user={id:'demo-owner',uid:'demo-owner',email:'owner@example.test',name:'Demo Owner',role:'customer',createdAt:'2026-12-01T00:00:00Z'};
   localStorage.setItem('nexova_users',JSON.stringify([user]));sessionStorage.setItem('nexova_demo_session',user.uid);
   for(const id of ['logistics','shipment-workspace'])localStorage.setItem('eazytool_pointing_auto_v1:'+id,'shown');
   for(const key of ['eazytool_telegram_channel_dismissed_until','eazytool_subscription_invite_dismissed_until'])localStorage.setItem(key,String(Date.now()+86400000));
   localStorage.setItem('eazytool_analytics_consent_v1','rejected');localStorage.setItem('eazytool_marketing_consent_v1','rejected');
  });
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==base)return route.abort();
   if(!url.pathname.startsWith('/api/'))return route.continue();
   if(url.pathname===`/api/logistics/shipments/${shipment.id}/email`){
    if(req.method()==='GET')return historyUnavailable?route.fulfill({status:503,json:{error:'Fictional history outage'}}):route.fulfill({json:{notifications:notification?[notification]:[],emailConfigured:true}});
    const body=req.postDataJSON();posts.push(body);
    if(mode==='rate-limit')return route.fulfill({status:429,json:{error:'Please wait a few minutes before sending again.',notStarted:true}});
    if(mode==='uncertain'){
     notification={id:body.requestId,userId:shipment.userId,shipmentId:shipment.id,eventId:event.id,recipientEmail:body.recipientEmail,shipmentStatus:'pending',status:'pending',createdAt:new Date().toISOString()};historyUnavailable=true;
     return route.fulfill({status:503,json:{error:'Fictional connection interruption'}});
    }
    if(mode==='review')return route.fulfill({json:{notification,duplicate:true,recovery:{state:'review',message:'This request needs support review before another email can be sent safely.'}}});
    notification={...notification,id:body.requestId,status:mode==='pending'?'pending':'accepted',providerMessageId:mode==='pending'?undefined:'provider-demo'};
    return route.fulfill({json:{notification,duplicate:true,recovery:mode==='pending'?{state:'wait',message:'Wait 30 seconds, then check the same request.'}:undefined}});
   }
   if(req.method()!=='GET'){unexpected.push(url.pathname);return route.fulfill({status:503,json:{}});}
   if(url.pathname===`/api/logistics/shipments/${shipment.id}`)return route.fulfill({json:{shipment,events:[event]}});
   if(url.pathname===`/api/logistics/shipments/${shipment.id}/messages`)return route.fulfill({json:{messages:[]}});
   if(url.pathname==='/api/subscriptions/access')return route.fulfill({json:{allowed:true}});
   if(url.pathname==='/api/subscriptions/status')return route.fulfill({json:{isSubscribed:true,isAdmin:false,planName:'All Access',expiresAt:'2099-01-01',includedTools:['*']}});
   return route.fulfill({json:{}});
  });
  const page=await context.newPage();page.setDefaultNavigationTimeout(120000);page.on('pageerror',error=>errors.push(error.message));
  try{
   await page.goto(base+`/platform/logistics-platform/shipments/${shipment.id}`);
   const confirmation=page.getByRole('checkbox',{name:/I confirm this recipient/});
   const send=page.getByRole('button',{name:'Send status email',exact:true});
   await confirmation.check();await send.click();
   await page.getByText('Please wait a few minutes before sending again.',{exact:true}).waitFor();
   assert.equal(await send.isEnabled(),true);assert.equal(await page.getByRole('button',{name:'Check email status',exact:true}).count(),0);
   mode='uncertain';await send.click();
   const check=page.getByRole('button',{name:'Check email status',exact:true});await check.waitFor();
   assert.equal(await check.isEnabled(),true);assert.equal(await page.getByLabel('Recipient email',{exact:true}).isDisabled(),true);
   const original=posts[1];assert.ok(original.requestId);assert.equal(posts.length,2);
   const storageKey='eazytool:shipment-email:demo-owner:shipment-demo';
   assert.equal(await page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)).requestId,storageKey),original.requestId);
   historyUnavailable=false;mode='accept';shipment.receiver.email='changed@example.test';event.description='New fictional shipment description';
   await page.reload();await check.waitFor();assert.equal(await check.isEnabled(),true);
   await check.click();
   await page.getByText('Email accepted for delivery to recipient@example.test.',{exact:true}).waitFor();
   assert.deepEqual(posts[2],original);assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),storageKey),null);
   assert.equal(await confirmation.isChecked(),false);
   // Existing requests can be checked without creating another message or requiring fresh send consent.
   notification={...notification,id:'logemail_historical123456789',status:'pending',createdAt:'2026-12-01T10:00:00Z'};mode='review';
   await page.reload();await page.getByRole('button',{name:'Check status',exact:true}).click();
   await page.getByText('This request needs support review before another email can be sent safely.',{exact:true}).waitFor();
   assert.deepEqual(posts[3],{requestId:notification.id,reconcile:true});assert.equal(await check.isEnabled(),true);
   // Refresh history alone resolves a subsequently confirmed request; it must not POST another email.
   const count=posts.length;notification={...notification,status:'accepted'};
   await page.getByRole('button',{name:'Refresh',exact:true}).click();
   await send.waitFor();assert.equal(posts.length,count);
   assert.equal(await page.getByLabel('Recipient email',{exact:true}).isEnabled(),true);
   await page.getByRole('heading',{name:'Email a shipment update',exact:true}).scrollIntoViewIfNeeded();
   await page.screenshot({path:path.join(output,`email-recovery-${width}.png`)});
   assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
   console.log(`PASS ${width}px: no indefinite spinner, definite rejection, original-key recovery after reload/receiver edits, history reconciliation, support review and no real sends.`);
  }finally{await context.close();}
 }
}finally{await browser.close();}
