import type { Booking, Flight } from "@/lib/airline/types";

export function itineraryRouteLabel(flight: Flight) {
  if (["Non-stop", "1 stop", "Layover"].includes(flight.itineraryRouteLabel ?? "")) return flight.itineraryRouteLabel!;
  return flight.stops === 0 ? "Non-stop" : `${flight.stops} stop${flight.stops === 1 ? "" : "s"}`;
}

export function applyItineraryRouteLabels(booking: Booking, labels: unknown): Booking {
  if (!Array.isArray(labels) || labels.length !== booking.flights.length || labels.some((label) => !["", "Non-stop", "1 stop", "Layover"].includes(label))) throw new Error("Choose a route label for each flight.");
  return { ...booking, flights: booking.flights.map((flight, index) => {
    const updated = { ...flight };
    if (labels[index] === "") delete updated.itineraryRouteLabel;
    else updated.itineraryRouteLabel = labels[index];
    return updated;
  }) };
}
