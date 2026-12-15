import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

function load(path, dependencies = {}, globals = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, Date, Request, Response, URL, AbortSignal, console, require: name => dependencies[name] ?? {}, ...globals });
  return exports;
}
const tracking = load('../src/lib/airline/demo-tracking.ts');
const cabins = load('../src/lib/airline/route-label.ts');
const booking = () => ({ id: 'demo-id', userId: 'owner', bookingReference: 'DEMO123', status: 'confirmed', passengers: [{ email: 'private@example.test' }], verificationToken: 'private-token', totalPrice: 999,
  flights: [{ id: 'flight', cabin: 'economy', stops: 0, price: 999, totalDurationMinutes: 120, segments: [{ id: 'leg', originCode: 'LOS', destinationCode: 'LHR', flightNumber: 'DE101', aircraft: 'Demo aircraft', departureTime: '2026-12-20T10:00:00.000Z', arrivalTime: '2026-12-20T12:00:00.000Z', durationMinutes: 120, airline: { id: 'demo-airline', code: 'DE', name: 'Demo Airline' } }] }] });
const input = { mode: 'demo', flightIndex: 0, segmentIndex: 0, status: 'in_air', latitude: 20, longitude: -10, progress: 50, location: 'Demo position', note: 'Simulation' };

test('manual tracking is tied to the saved leg and rejects invalid or incomplete positions', () => {
  const original = booking();
  const saved = tracking.applyDemoTracking(original, { ...input, userId: 'attacker', legKey: 'invented' }, '2026-12-20T11:00:00.000Z');
  assert.equal(saved.userId, 'owner');
  assert.equal(tracking.getDemoTracking(saved).latitude, 20);
  assert.equal(original.demoTracking, undefined);
  for (const change of [{ latitude: 91 }, { longitude: null }, { progress: 101 }, { flightIndex: -1 }, { status: 'unknown' }, { mode: 'live' }, { speedKnots: Infinity }]) {
    assert.throws(() => tracking.applyDemoTracking(original, { ...input, ...change }));
  }
  for (const field of ['originCode', 'destinationCode', 'flightNumber', 'departureTime', 'arrivalTime']) {
    const changed = structuredClone(saved); changed.flights[0].segments[0][field] = 'changed';
    assert.equal(tracking.getDemoTracking(changed), null, field);
  }
  const changed = structuredClone(saved); changed.flights[0].segments[0].airline.code = 'OTHER';
  assert.equal(tracking.getDemoTracking(changed), null);
  assert.equal(tracking.demoTrackingFor({ ...saved, status: 'cancelled' }).status, 'cancelled');
});
test('schedule preview uses exact saved times, connections and cancellation without inventing telemetry', () => {
  const record = booking();
  const at = time => tracking.demoTrackingFor(record, Date.parse(time));
  assert.equal(at('2026-12-20T09:00:00Z').status, 'scheduled');
  assert.equal(at('2026-12-20T11:00:00Z').progress, 50);
  assert.equal(at('2026-12-20T11:00:00Z').latitude, null);
  assert.equal(at('2026-12-20T13:00:00Z').status, 'landed');
  record.flights[0].segments.push({ ...record.flights[0].segments[0], originCode: 'LHR', destinationCode: 'JFK', departureTime: '2026-12-20T14:00:00Z', arrivalTime: '2026-12-20T20:00:00Z' });
  assert.equal(at('2026-12-20T13:00:00Z').status, 'layover');
  assert.equal(at('2026-12-20T13:00:00Z').segmentIndex, 1);
  record.status = 'cancelled';
  assert.equal(at('2026-12-20T15:00:00Z').status, 'cancelled');
});
test('public lookup reflects cabin edits and excludes account, passenger, price and token data', () => {
  const saved = tracking.applyDemoTracking(booking(), input);
  for (const cabin of ['economy', 'business', 'first', 'premium_economy']) {
    const edited = cabins.applyItineraryCabins(saved, [cabin]);
    const result = tracking.publicBookingStatus(edited);
    assert.equal(result.flights[0].cabin, cabin);
    assert.equal(result.demoTracking.latitude, 20);
    const json = JSON.stringify(result);
    for (const secret of ['private@example.test', 'private-token', 'passengers', 'userId', 'totalPrice', '"price"']) assert.ok(!json.includes(secret), secret);
  }
  assert.throws(() => cabins.applyItineraryCabins(saved, ['invalid']));
  assert.throws(() => cabins.applyItineraryCabins(saved, []));
});
test('owner-only PATCH applies validated tracking and never saves rejected requests', async () => {
  let caller = { uid: 'owner' }, denied = false, savedCount = 0;
  class OwnershipError extends Error {}
  const route = load('../src/app/api/airline/bookings/[id]/route.ts', {
    'next/server': { NextResponse: Response }, '@/lib/airline/demo-tracking': tracking, '@/lib/airline/route-label': cabins,
    '@/lib/licensing/verify-auth': { verifyCaller: async () => caller },
    '@/lib/airline/server-bookings': { AirlineBookingOwnershipError: OwnershipError, AirlineBookingConflictError: class extends Error {}, AirlineBookingStoreUnavailableError: class extends Error {},
      getOwnedBooking: async (id, uid) => { assert.equal(uid, 'owner'); if (denied) throw new OwnershipError('Denied'); return booking(); },
      saveOwnedBooking: async (record, uid) => { assert.equal(uid, 'owner'); savedCount++; return record; } },
  });
  const request = value => new Request('https://local.test/api/booking/demo-id', { method: 'PATCH', body: JSON.stringify({ tracking: value }) });
  const context = { params: Promise.resolve({ id: 'demo-id' }) };
  assert.equal((await route.PATCH(request(input), context)).status, 200);
  assert.equal((await route.PATCH(request({ ...input, latitude: 100 }), context)).status, 400);
  denied = true; assert.equal((await route.PATCH(request(input), context)).status, 403);
  caller = null; assert.equal((await route.PATCH(request(input), context)).status, 401);
  assert.equal(savedCount, 1);
});
test('production cannot report a browser-only booking as successfully saved', async () => {
  let cached = 0;
  const dependencies = {
    '@/lib/licensing/client-auth': { getAuthHeaders: async () => ({}) },
    '@/lib/airline/services/store': { upsert: async () => { cached++; } },
  };
  const globals = environment => ({ process: { env: { NODE_ENV: environment } }, fetch: async () => Response.json({ error: 'Storage unavailable' }, { status: 503 }) });
  const production = load('../src/lib/airline/services/bookings.ts', dependencies, globals('production'));
  await assert.rejects(production.createBooking(booking()), /Storage unavailable/);
  assert.equal(cached, 0);
  const development = load('../src/lib/airline/services/bookings.ts', dependencies, globals('development'));
  await development.createBooking(booking());
  assert.equal(cached, 3);
});
