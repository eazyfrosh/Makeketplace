import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
const exports = {};
runInNewContext(ts.transpileModule(readFileSync(new URL("../src/lib/airline/schedule.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports });
const apply = exports.applyItinerarySchedule;
const segment = { id: "leg", departureTime: "2026-12-10T10:00:00.000Z", arrivalTime: "2026-12-10T12:00:00.000Z", durationMinutes: 120 };
const booking = { id: "booking", userId: "owner", bookingReference: "SAMPLE", boardingTime: "2026-12-10T09:15:00.000Z", flights: [{ segments: [segment], totalDurationMinutes: 120 }] };
test("overnight schedule updates durations and boarding time while preserving booking identity", () => {
  const updated = apply(booking, [[{ departureTime: "2026-12-12T23:00:00.000Z", arrivalTime: "2026-12-13T02:30:00.000Z" }]]);
  assert.equal(updated.flights[0].totalDurationMinutes, 210);
  assert.equal(updated.flights[0].segments[0].durationMinutes, 210);
  assert.equal(updated.boardingTime, "2026-12-12T22:15:00.000Z");
  assert.equal(updated.userId, booking.userId);
  assert.equal(updated.bookingReference, booking.bookingReference);
  assert.equal(booking.flights[0].segments[0].departureTime, segment.departureTime);
});
test("rejects missing legs, invalid calendar dates, reversed times and overlapping connections", () => {
  assert.throws(() => apply(booking, []));
  assert.throws(() => apply(booking, [[{ departureTime: "0", arrivalTime: segment.arrivalTime }]]));
  assert.throws(() => apply(booking, [[{ departureTime: "2026-02-31T10:00:00.000Z", arrivalTime: "2026-03-05T10:00:00.000Z" }]]));
  assert.throws(() => apply(booking, [[{ departureTime: segment.arrivalTime, arrivalTime: segment.departureTime }]]));
  assert.throws(() => apply({ ...booking, flights: [{ segments: [segment, segment] }] }, [[segment, segment]]), /previous flight arrives/);
});
