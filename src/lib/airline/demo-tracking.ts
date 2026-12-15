import type { Booking, BookingStatusSummary, DemoFlightTracking } from "@/lib/airline/types";

export const TRACKING_STATUSES = { scheduled: "Scheduled", boarding: "Boarding", in_air: "In flight", landed: "Landed", layover: "Layover", delayed: "Delayed", cancelled: "Cancelled" } as const;

function text(value: unknown, max: number) {
  if (typeof value !== "string" || value.length > max) throw new Error(`Use text of up to ${max} characters.`);
  return value.trim();
}
function number(value: unknown, min: number, max: number, optional = true): number | null {
  if (optional && (value === null || value === undefined || value === "")) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) throw new Error(`Enter a number between ${min} and ${max}.`);
  return value;
}
export function trackingLegKey(booking: Pick<BookingStatusSummary, "flights">, flightIndex: number, segmentIndex: number) {
  const segment = booking.flights[flightIndex]?.segments[segmentIndex];
  if (!segment) throw new Error("Choose a flight leg from this itinerary.");
  return JSON.stringify([segment.originCode, segment.destinationCode, segment.airline.code, segment.flightNumber, segment.departureTime, segment.arrivalTime]);
}
function fields(booking: Pick<BookingStatusSummary, "flights">, value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Enter valid demo tracking details.");
  const input = value as Record<string, unknown>;
  if (input.mode !== undefined && input.mode !== "demo") throw new Error("Only demo tracking can be configured here.");
  if (!Number.isInteger(input.flightIndex) || !Number.isInteger(input.segmentIndex)) throw new Error("Choose a flight leg.");
  const flightIndex = input.flightIndex as number, segmentIndex = input.segmentIndex as number;
  const legKey = trackingLegKey(booking, flightIndex, segmentIndex);
  if (typeof input.status !== "string" || !Object.hasOwn(TRACKING_STATUSES, input.status)) throw new Error("Choose a valid demo flight status.");
  const latitude = number(input.latitude, -90, 90), longitude = number(input.longitude, -180, 180);
  if ((latitude === null) !== (longitude === null)) throw new Error("Enter both latitude and longitude, or leave both blank.");
  return {
    mode: "demo" as const, source: "manual" as const, flightIndex, segmentIndex, legKey,
    status: input.status as DemoFlightTracking["status"], location: text(input.location ?? "", 120),
    latitude, longitude, altitudeFeet: number(input.altitudeFeet, 0, 60000), speedKnots: number(input.speedKnots, 0, 1500),
    heading: number(input.heading, 0, 360), progress: number(input.progress, 0, 100, false)!, note: text(input.note ?? "", 500),
  };
}
export function applyDemoTracking(booking: Booking, value: unknown, now = new Date().toISOString()): Booking {
  const parsed = fields(booking, value);
  const input = value as Record<string, unknown>;
  const boardingTime = text(input.boardingTime ?? booking.boardingTime ?? "", 32);
  if (boardingTime && !Number.isFinite(Date.parse(boardingTime))) throw new Error("Choose a valid boarding date and time.");
  return { ...booking, gate: text(input.gate ?? booking.gate ?? "", 30), terminal: text(input.terminal ?? booking.terminal ?? "", 30), boardingTime,
    demoTracking: { ...parsed, updatedAt: now } };
}
/** A changed route/airline/schedule invalidates an old position automatically. */
export function getDemoTracking(booking: Pick<BookingStatusSummary, "flights" | "demoTracking">): DemoFlightTracking | null {
  const tracking = booking.demoTracking;
  if (!tracking || tracking.mode !== "demo" || tracking.source === "schedule") return null;
  try {
    const parsed = fields(booking, tracking);
    if (parsed.legKey !== tracking.legKey || !Number.isFinite(Date.parse(tracking.updatedAt))) return null;
    return { ...parsed, updatedAt: tracking.updatedAt };
  } catch { return null; }
}
/** A schedule preview, never aircraft telemetry. Every leg comes from this booking. */
export function demoTrackingFor(booking: BookingStatusSummary, now = Date.now()): DemoFlightTracking | null {
  const manual = getDemoTracking(booking);
  if (manual) return booking.status === 'cancelled' ? { ...manual, status: 'cancelled', progress: 0 } : manual;
  const legs = booking.flights.flatMap((flight, fi) => flight.segments.map((segment, si) => ({ segment, fi, si })));
  if (!legs.length) return null;
  const upcoming = legs.findIndex(leg => Date.parse(leg.segment.arrivalTime) > now);
  const index = upcoming < 0 ? legs.length - 1 : upcoming;
  const { segment, fi, si } = legs[index];
  const departure = Date.parse(segment.departureTime), arrival = Date.parse(segment.arrivalTime);
  if (!Number.isFinite(departure) || !Number.isFinite(arrival) || arrival <= departure) return null;
  let status: DemoFlightTracking['status'] = now < departure ? (index > 0 ? 'layover' : 'scheduled') : now >= arrival ? 'landed' : 'in_air';
  if (booking.status === 'cancelled') status = 'cancelled';
  const progress = status === 'cancelled' ? 0 : Math.max(0, Math.min(100, Math.round((now - departure) / (arrival - departure) * 100)));
  return { mode: 'demo', source: 'schedule', flightIndex: fi, segmentIndex: si, legKey: trackingLegKey(booking, fi, si), status,
    location: status === 'in_air' ? `On route ${segment.originCode} → ${segment.destinationCode}` : status === 'landed' ? `At ${segment.destinationCode}` : `At ${segment.originCode}`,
    latitude: null, longitude: null, altitudeFeet: null, speedKnots: null, heading: null, progress,
    note: booking.status === 'cancelled' ? 'This sample itinerary has been cancelled.' : 'We are pleased to confirm that your flight reservation has been successfully secured.', updatedAt: new Date(now).toISOString() };
}
export function publicBookingStatus(booking: BookingStatusSummary): BookingStatusSummary {
  return {
    bookingReference: booking.bookingReference.trim().toUpperCase(), status: booking.status,
    gate: booking.gate, terminal: booking.terminal, boardingTime: booking.boardingTime,
    updatedAt: booking.updatedAt,
    demoTracking: demoTrackingFor(booking),
    flights: booking.flights.map(flight => ({
      id: flight.id, cabin: flight.cabin, stops: flight.stops, totalDurationMinutes: flight.totalDurationMinutes,
      ...(flight.itineraryRouteLabel ? { itineraryRouteLabel: flight.itineraryRouteLabel } : {}),
      segments: flight.segments.map(segment => ({
        id: segment.id, flightNumber: segment.flightNumber, originCode: segment.originCode, destinationCode: segment.destinationCode,
        departureTime: segment.departureTime, arrivalTime: segment.arrivalTime, durationMinutes: segment.durationMinutes, aircraft: segment.aircraft,
        airline: { id: segment.airline.id, name: segment.airline.name, code: segment.airline.code, logoSrc: segment.airline.logoSrc, logoColor: segment.airline.logoColor,
          rating: segment.airline.rating, baggageAllowance: segment.airline.baggageAllowance, aircraftTypes: segment.airline.aircraftTypes, cabins: segment.airline.cabins,
          founded: segment.airline.founded, hubAirport: segment.airline.hubAirport },
      })),
    })),
  };
}
export function skyBookTrackingUrl(reference: string) {
  return `https://skybookinc.app/flight-status?reference=${encodeURIComponent(reference.trim().toUpperCase())}`;
}
