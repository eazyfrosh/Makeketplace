# Cabins and correlated demo flight tracking

The search form has a visible **Cabin class** selector: Economy, Premium Economy, Business Class and First Class. Premium Economy is preserved for existing users. The chosen class follows the saved flight into the itinerary, PDF, email and tracking page. Existing itineraries can change cabin in **Edit dates, times and amount**; the entered ticket amount is retained unless the owner changes it explicitly.

Open an itinerary from **My Trips → View details**, or after creating it, and choose **Edit tracking**. The editor chooses a flight leg from that same itinerary. It does not maintain a second airline, route or schedule. Owners may set status, location label, route progress, speed, heading, gate, terminal, boarding time and a public update. Latitude, longitude and altitude controls are removed. Saving the simplified form clears those legacy fields. Only the authenticated owner can save changes.

The default progress is derived from the itinerary's exact saved leg dates/times, including connections. Owner-entered progress overrides it. A visible **Sample tracking** badge and explanation distinguish the editable preview from a live aircraft feed. A route/flight-number/airline/schedule change invalidates an old manually saved position and returns to the new itinerary's schedule preview. Cabin and amount edits retain progress but display the new class and details.

Use **Open tracking on SkyBook**, or paste the code into **skybookinc.app → Track itinerary**. SkyBook checks EazyTool first through its server-side `/api/itinerary-status` proxy. Local SkyBook records are considered only after an explicit EazyTool not-found response, never after an upstream outage. No-store responses, manual Refresh, 30-second polling and visibility refresh show subsequent saved changes. Background failures retain the last result with a warning.

Public status responses exclude passenger names, emails, phone numbers, passports, dates of birth, prices, account IDs and verification tokens. Notes are deliberately public and labelled as such in the editor. Production saves fail visibly when durable storage is unavailable; a local-only success is not presented as a cross-app booking.

Deploy both EazyTool and SkyBook. SkyBook defaults to `https://www.eazytool.app`; `EAZYTOOLS_ORIGIN` is an optional server-side override. No new provider credentials, subscription or live-flight API is required. The new route illustration shows itinerary progress rather than geographic aircraft coordinates; no external map is loaded. Older coordinate fields remain API-compatible but are not displayed.

## Verification

Run the airline regression tests, including `node --test tests/airline-demo-tracking.test.mjs`, and `npm run build`. In SkyBook run `node --test tests/itinerary-status.test.mjs` and its production build.

For the paired browser test, start the EazyTool production build on `127.0.0.1:3112`. Start SkyBook on `127.0.0.1:3113` with `EAZYTOOLS_ORIGIN=http://127.0.0.1:3114`. Run `node tests/flight-demo-tracking-ui.mjs` from EazyTool. The test starts a fictional backend on port 3114, intercepts EazyTool booking edits, blocks external browser traffic and unrelated writes, and verifies the real SkyBook proxy. No live accounts or bookings are modified. Screenshots are written to the parent workspace's `output/flight-demo-tracking` directory.
