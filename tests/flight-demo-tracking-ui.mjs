import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { runInNewContext } from 'node:vm';
import path from 'node:path';
import { chromium } from 'playwright';
import ts from 'typescript';
const eazy = 'http://127.0.0.1:3112', sky = 'http://127.0.0.1:3113';
const output = path.resolve('../output/flight-demo-tracking');
await mkdir(output, { recursive: true });
function load(file, dependencies = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, Date, require: name => dependencies[name] ?? {} });
  return exports;
}
const tracking = load('src/lib/airline/demo-tracking.ts');
const extras = load('src/lib/airline/data/extras-pricing.ts');
const schedule = load('src/lib/airline/schedule.ts', { '@/lib/airline/data/extras-pricing': extras });
const labels = load('src/lib/airline/route-label.ts');
const airline = { id: 'demo', name: 'Demo Airways', code: 'DE', logoSrc: '/airlines/british-airways.svg', logoColor: '#234567', rating: 4, baggageAllowance: { carryOn: '7kg', checked: '23kg' }, aircraftTypes: ['Demo aircraft'], cabins: ['economy', 'business', 'first'], founded: 2020, hubAirport: 'LOS' };
let booking = { id: 'tracking-demo-booking', userId: 'tracking-demo', bookingReference: 'DEMO123', verificationToken: 'fictional-token', status: 'confirmed', currency: 'USD', ticketPrice: 500, totalPrice: 500, createdAt: '2026-12-01T00:00:00.000Z', seatAssignment: '12A', passengers: [{ id: 'p', firstName: 'Demo', lastName: 'Learner', email: 'private@example.test', dateOfBirth: '1990-01-01', nationality: 'NG', passportNumber: 'SAMPLE', phone: '', type: 'adult', gender: 'other' }], extras: { extraBaggage: false, seatSelection: null, meal: null, travelInsurance: false, priorityBoarding: false },
  flights: [{ id: 'flight', cabin: 'economy', price: 500, currency: 'USD', stops: 0, totalDurationMinutes: 120, availableSeats: 10, refundable: true, baggageIncluded: '23kg', segments: [{ id: 'leg', airline, flightNumber: 'DE101', originCode: 'LOS', destinationCode: 'LHR', departureTime: '2026-12-20T10:00:00.000Z', arrivalTime: '2026-12-20T12:00:00.000Z', durationMinutes: 120, aircraft: 'Demo aircraft' }] }] };
let upstreamFailure = false, upstreamCalls = 0;
// Fictional authoritative backend: exercises SkyBook's actual server proxy without any customer records.
const backend = createServer((req, res) => {
  upstreamCalls++;
  const url = new URL(req.url, 'http://127.0.0.1:3114');
  res.setHeader('Content-Type', 'application/json');
  if (upstreamFailure) { res.writeHead(503); res.end('{}'); return; }
  if (url.pathname !== '/api/airline/bookings/status' || url.searchParams.get('reference') !== booking.bookingReference) { res.writeHead(404); res.end('{}'); return; }
  res.end(JSON.stringify({ booking: tracking.publicBookingStatus(booking) }));
});
await new Promise(resolve => backend.listen(3114, '127.0.0.1', resolve));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Africa/Lagos' });
const errors = [], writes = [];
await context.addInitScript(() => {
  if (location.port !== '3112') return;
  const user = { id: 'tracking-demo', uid: 'tracking-demo', email: 'demo@example.test', name: 'Demo Member', role: 'customer', createdAt: '2026-12-01T00:00:00.000Z' };
  localStorage.setItem('nexova_users', JSON.stringify([user])); sessionStorage.setItem('nexova_demo_session', user.uid);
  for (const key of ['eazytool_telegram_channel_dismissed_until', 'eazytool_subscription_invite_dismissed_until']) localStorage.setItem(key, String(Date.now() + 86400000));
  for (const id of ['flight-search', 'flight-workspace', 'dashboard']) localStorage.setItem('eazytool_pointing_auto_v1:' + id, 'shown');
  localStorage.setItem('eazytool_analytics_consent_v1', 'rejected'); localStorage.setItem('eazytool_marketing_consent_v1', 'rejected');
});
await context.route('**/*', async route => {
  const req = route.request(), url = new URL(req.url());
  if (![eazy, sky].includes(url.origin)) return route.abort();
  if (url.origin === sky) { if (req.method() !== 'GET') { writes.push(url.pathname); return route.abort(); } return route.continue(); }
  if (!url.pathname.startsWith('/api/')) return route.continue();
  if (url.pathname === '/api/airline/bookings/tracking-demo-booking') {
    if (req.method() === 'PATCH') {
      const body = req.postDataJSON();
      if (body.tracking) booking = tracking.applyDemoTracking(booking, body.tracking);
      else {
        booking = schedule.applyItinerarySchedule(booking, body.schedule);
        if (body.ticketPrice !== undefined) booking = schedule.applyItineraryAmount(booking, body.ticketPrice);
        if (body.routeLabels) booking = labels.applyItineraryRouteLabels(booking, body.routeLabels);
        if (body.cabins) booking = labels.applyItineraryCabins(booking, body.cabins);
        booking.demoTracking = tracking.getDemoTracking(booking);
      }
      booking.updatedAt = new Date().toISOString();
      return route.fulfill({ json: { booking } });
    }
    if (req.method() === 'GET') return route.fulfill({ json: { booking } });
  }
  if (req.method() !== 'GET') { writes.push(url.pathname); return route.fulfill({ status: 503, json: { error: 'Writes blocked' } }); }
  if (url.pathname === '/api/subscriptions/status') return route.fulfill({ json: { isSubscribed: true, isAdmin: false, planName: 'All Access', expiresAt: '2099-01-01', includedTools: ['*'] } });
  if (url.pathname === '/api/subscriptions/access') return route.fulfill({ json: { allowed: true } });
  if (url.pathname === '/api/wallet') return route.fulfill({ json: { wallet: { balanceMinor: 0, heldMinor: 0 }, recentTransactions: [], limits: { minimumDepositMinor: 100000, maximumSingleDepositMinor: 100000000 } } });
  return route.fulfill({ json: {} });
});
const owner = await context.newPage(), publicPage = await context.newPage();
for (const page of [owner, publicPage]) page.on('pageerror', error => errors.push(error.message));
try {
  await owner.goto(eazy + '/platform/airline-booking-platform');
  const cabin = owner.getByLabel('Cabin class', { exact: true });
  await cabin.waitFor();
  assert.deepEqual(await cabin.locator('option').evaluateAll(nodes => nodes.map(node => node.textContent)), ['Economy', 'Premium Economy', 'Business Class', 'First Class']);
  await cabin.selectOption('first'); assert.equal(await cabin.inputValue(), 'first');
  console.log('PASS Visible cabin choices');
  await owner.goto(eazy + '/platform/airline-booking-platform/trips/tracking-demo-booking');
  await owner.getByRole('button', { name: 'Edit demo tracking', exact: true }).click();
  await owner.getByLabel('Demo flight status').selectOption('in_air');
  await owner.getByLabel('Location label', { exact: true }).fill('Demo position on LOS to LHR route');
  for (const [label, value] of [['Latitude', '20'], ['Longitude', '-10'], ['Altitude (feet)', '32000'], ['Ground speed (knots)', '450'], ['Heading (degrees)', '340'], ['Gate', 'B12'], ['Terminal', '2']]) await owner.getByLabel(label, { exact: true }).fill(value);
  await owner.getByLabel('Public demo update').fill('Fictional itinerary position for demonstration.');
  await owner.getByRole('slider', { name: 'Demo route progress', exact: true }).fill('45');
  await owner.getByRole('button', { name: 'Save demo tracking', exact: true }).click();
  await owner.getByRole('button', { name: 'Edit demo tracking', exact: true }).waitFor();
  await owner.getByText('Demo position: 20.0000, -10.0000', { exact: true }).waitFor();
  assert.equal(booking.demoTracking.latitude, 20);
  assert.match(await owner.getByRole('link', { name: /Open tracking on SkyBook/ }).getAttribute('href'), /skybookinc.app\/flight-status\?reference=DEMO123$/);
  await publicPage.goto(sky + '/');
  await publicPage.getByLabel('Booking code', { exact: true }).fill('DEMO123');
  await publicPage.getByRole('button', { name: 'Track itinerary', exact: true }).click();
  await publicPage.waitForURL('**/flight-status?reference=DEMO123');
  await publicPage.getByText('Demo position: 20.0000, -10.0000', { exact: true }).waitFor();
  await publicPage.getByText('Demo Airways · DE101', { exact: true }).waitFor();
  assert.ok(upstreamCalls > 0);
  await publicPage.getByRole('button', { name: 'Show map', exact: true }).click();
  assert.match(await publicPage.getByTitle('Demo position map', { exact: true }).getAttribute('src'), /marker=20%2C-10/);
  for (const width of [390, 1440]) {
    await publicPage.setViewportSize({ width, height: 950 });
    assert.equal(await publicPage.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await publicPage.screenshot({ path: path.join(output, `skybook-${width}.png`), fullPage: true });
    await owner.setViewportSize({ width, height: 950 });
    assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await owner.screenshot({ path: path.join(output, `eazytool-${width}.png`), fullPage: true });
  }
  console.log('PASS Owner edit appears through actual SkyBook proxy; phone and desktop layouts fit');
  await owner.getByRole('button', { name: 'Edit dates, times and amount', exact: true }).click();
  await owner.getByLabel('Flight 1 cabin class').selectOption('business');
  await owner.getByLabel('Departure date and time', { exact: true }).fill('2026-12-21T11:00');
  await owner.getByLabel('Arrival date and time', { exact: true }).fill('2026-12-21T13:00');
  await owner.getByRole('button', { name: /Save changes|Save dates|Save itinerary/ }).click();
  await owner.getByRole('button', { name: 'Edit dates, times and amount', exact: true }).waitFor();
  assert.equal(booking.demoTracking, null);
  await publicPage.getByRole('button', { name: 'Refresh', exact: true }).click();
  await publicPage.getByText('Business Class', { exact: true }).waitFor();
  await publicPage.getByText('Simulation · schedule-based', { exact: true }).waitFor();
  assert.equal(await publicPage.getByText('Demo position: 20.0000, -10.0000', { exact: true }).count(), 0);
  const response = await publicPage.request.get(sky + '/api/itinerary-status?reference=DEMO123');
  const exposed = await response.json();
  assert.equal(exposed.booking.flights[0].segments[0].departureTime, booking.flights[0].segments[0].departureTime);
  assert.ok(!JSON.stringify(exposed).includes('private@example.test'));
  console.log('PASS Cabin/schedule edit updates SkyBook and clears outdated position');
  await publicPage.clock.install();
  booking = tracking.applyDemoTracking(booking, { mode: 'demo', flightIndex: 0, segmentIndex: 0, status: 'in_air', latitude: 25, longitude: -8, progress: 60, location: 'Updated demo position', note: 'Simulation' });
  await publicPage.clock.fastForward(31_000);
  await publicPage.getByText('Demo position: 25.0000, -8.0000', { exact: true }).waitFor();
  console.log('PASS Automatic 30-second refresh displays a later saved position');
  upstreamFailure = true;
  await publicPage.getByRole('button', { name: 'Refresh', exact: true }).click();
  await publicPage.getByRole('alert').filter({ hasText: 'last saved details' }).waitFor();
  await publicPage.getByText('Business Class', { exact: true }).waitFor();
  upstreamFailure = false;
  await publicPage.getByLabel('Booking code', { exact: true }).fill('MISSING123');
  await publicPage.getByRole('button', { name: 'Track itinerary', exact: true }).click();
  await publicPage.getByRole('heading', { name: 'Booking not found', exact: true }).waitFor();
  assert.equal(await publicPage.getByText('Business Class', { exact: true }).count(), 0);
  assert.deepEqual(errors, []); assert.deepEqual(writes, []);
  console.log('PASS Upstream failure preserves clearly marked last details; wrong code cannot show another itinerary; no client errors or real writes');
} catch (error) {
  await owner.screenshot({ path: path.join(output, 'failure-owner.png'), fullPage: true }).catch(() => {});
  await publicPage.screenshot({ path: path.join(output, 'failure-public.png'), fullPage: true }).catch(() => {});
  throw error;
} finally { await browser.close(); await new Promise(resolve => backend.close(resolve)); }
