import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { randomUUID } from 'node:crypto';
import * as zod from 'zod';
import { BlobAccessError, BlobError, BlobStoreNotFoundError } from '@vercel/blob';
import ts from 'typescript';

export function loadLogisticsModule(path, dependencies = {}, globals = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL('../../' + path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, Date, URL, Request, Response, File, Blob, FormData, AbortSignal,
    console, require(name) { if (name in dependencies) return dependencies[name]; throw Error('Unexpected dependency: ' + name); }, ...globals });
  return exports;
}

export function shipmentInput() {
  const contact = { name: 'Demo Sender', email: 'sender@example.test', phone: '+2348000000000', address: '12 Example Street', city: 'Lagos', country: 'Nigeria', postalCode: '100001' };
  return { carrierCode: 'DHL', serviceType: 'standard', sender: contact, receiver: { ...contact, name: 'Demo Receiver', email: 'receiver@example.test', city: 'Abuja' }, weightKg: 2, lengthCm: 30, widthCm: 20, heightCm: 15, packageType: 'box', estimatedDeliveryDate: '2027-01-20', shippingCost: 0, insured: false };
}

export function createLogisticsHarness(options = {}) {
  const state = { authenticated: true, caller: { uid: 'member-1', email: 'member@example.test', role: 'customer' },
    license: null, subscription: { id: 'sub-1', planId: 'all-access', status: 'active', expiresAt: '2099-01-01', billingCycle: 'monthly' },
    plan: { id: 'all-access', name: 'All Access', includedTools: ['*'] }, lookupFailure: false,
    storageConfigured: true, oidcStoreConfigured: false, oidcIdentityConfigured: false, uploadFailure: null, ...options };
  const records = [], events = [], uploads = [], syncs = [], diagnostics = [], lookups = [];
  const globals = { console: { error: (...args) => diagnostics.push(args) }, process: { env: {
    get BLOB_READ_WRITE_TOKEN() { return state.storageConfigured ? 'fictional-test-token' : ''; },
    get BLOB_STORE_ID() { return state.oidcStoreConfigured ? 'store_fixture' : ''; },
    get VERCEL_OIDC_TOKEN() { return state.oidcIdentityConfigured ? 'fictional-managed-identity' : ''; },
  } } };
  const service = loadLogisticsModule('src/lib/licensing/service-access.ts', {
    'server-only': {},
    '@/lib/licensing/store': { getLicenseForUserAndService: async (uid, slug) => { lookups.push(['license', uid, slug]); if (state.lookupFailure) throw Error('private-backend-diagnostic'); return state.license; } },
    '@/lib/subscriptions/store': { getSubscriptionForUser: async uid => { lookups.push(['subscription', uid]); return state.subscription; }, getPlan: async () => state.plan },
    '@/lib/subscriptions/server': { reconcilePendingSubscriptionForUser: async () => {} },
  }, globals);
  const access = loadLogisticsModule('src/lib/logistics/access.ts', { 'server-only': {}, 'next/server': { NextResponse: Response }, '@/lib/licensing/service-access': service }, globals);
  const types = loadLogisticsModule('src/lib/logistics/types.ts');
  const validation = loadLogisticsModule('src/lib/logistics/validation.ts', { zod, '@/lib/logistics/types': types });
  const policy = loadLogisticsModule('src/lib/logistics/image-policy.ts');
  const blob = { BlobAccessError, BlobError, BlobStoreNotFoundError, put: options.blobPut ?? (async (pathname, file, options) => {
    if (state.uploadFailure) throw state.uploadFailure;
    const upload = { pathname, file, options, url: 'https://fixture.public.blob.vercel-storage.com/' + pathname };
    uploads.push(upload); return { url: upload.url };
  }) };
  const auth = { verifyCaller: async () => state.authenticated ? state.caller : null };
  const uploadRoute = loadLogisticsModule('src/app/api/logistics/content-image/route.ts', {
    'node:crypto': { randomUUID }, '@vercel/blob': blob, 'next/server': { NextResponse: Response },
    '@/lib/logistics/access': access, '@/lib/licensing/verify-auth': auth, '@/lib/logistics/image-policy': policy,
  }, globals);
  const shipmentRoute = loadLogisticsModule('src/app/api/logistics/shipments/route.ts', {
    'next/server': { NextResponse: Response }, '@/lib/licensing/verify-auth': auth, '@/lib/logistics/access': access,
    '@/lib/logistics/store': {
      createShipmentRecord: async shipment => records.push(structuredClone(shipment)),
      updateShipmentRecord: async shipment => { const i = records.findIndex(record => record.id === shipment.id); records[i] = structuredClone(shipment); },
      createTrackingEvent: async event => events.push(structuredClone(event)),
      getShipmentsForUser: async uid => records.filter(record => record.userId === uid),
      getTrackingEventsForShipment: async id => events.filter(event => event.shipmentId === id),
    },
    '@/lib/logistics/data/tracking-number': { generateShipmentNumber: () => 'SHIP-FIXTURE', generateTrackingNumber: () => 'DHL-FIXTURE-' + records.length },
    '@/lib/logistics/data/carriers': { getCarrier: code => ({ code }) },
    '@/lib/logistics/tracknova-sync': { syncShipmentToTrackNova: async (...args) => { syncs.push(args); return { synced: true }; } },
    '@/lib/logistics/tracking-url': { getTrackNovaTrackingUrl: code => 'https://www.tracknova.app/track?q=' + code },
    '@/lib/logistics/tracking-event-templates': { TRACKING_EVENT_DESCRIPTION_TEMPLATES: {} },
    '@/lib/logistics/validation': validation,
  }, globals);
  return { state, records, events, uploads, syncs, diagnostics, lookups, uploadRoute, shipmentRoute, policy, BlobAccessError, BlobError, BlobStoreNotFoundError };
}
