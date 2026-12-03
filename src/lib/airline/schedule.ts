import type { Booking } from "@/lib/airline/types";
import { computeExtrasTotal } from "@/lib/airline/data/extras-pricing";

export function applyItineraryAmount(booking: Booking, ticketPrice: unknown): Booking {
  if (typeof ticketPrice !== "number" || !Number.isFinite(ticketPrice) || ticketPrice < 0 || ticketPrice > 100000000 || Math.abs(ticketPrice * 100 - Math.round(ticketPrice * 100)) > 0.00001) {
    throw new Error("Enter a ticket amount from 0 to 100,000,000 with up to two decimal places.");
  }
  const ticketMinor = Math.round(ticketPrice * 100);
  return { ...booking, ticketPrice: ticketMinor / 100, totalPrice: (ticketMinor + Math.round(computeExtrasTotal(booking.extras) * 100)) / 100 };
}

export type ItinerarySchedule = { departureTime: string; arrivalTime: string }[][];

export function applyItinerarySchedule(booking: Booking, schedule: unknown): Booking {
  if (!Array.isArray(schedule) || schedule.length !== booking.flights.length) throw new Error("Enter dates and times for every flight.");
  let previousArrival = -Infinity;
  const flights = booking.flights.map((flight, flightIndex) => {
    const entries = schedule[flightIndex];
    if (!Array.isArray(entries) || entries.length !== flight.segments.length) throw new Error("Enter dates and times for every flight leg.");
    const segments = flight.segments.map((segment, segmentIndex) => {
      const entry = entries[segmentIndex];
      const isoDate = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
      const departure = typeof entry?.departureTime === "string" && isoDate.test(entry.departureTime) ? Date.parse(entry.departureTime) : NaN;
      const arrival = typeof entry?.arrivalTime === "string" && isoDate.test(entry.arrivalTime) ? Date.parse(entry.arrivalTime) : NaN;
      if (!Number.isFinite(departure) || !Number.isFinite(arrival)) throw new Error("Enter a valid departure and arrival date and time.");
      if (new Date(departure).toISOString() !== entry.departureTime || new Date(arrival).toISOString() !== entry.arrivalTime) throw new Error("Enter a valid calendar date and time.");
      if (arrival <= departure) throw new Error("Arrival must be after departure. For overnight flights, choose the next arrival date.");
      if (departure < previousArrival) throw new Error("Each flight must depart after the previous flight arrives.");
      previousArrival = arrival;
      return { ...segment, departureTime: new Date(departure).toISOString(), arrivalTime: new Date(arrival).toISOString(), durationMinutes: Math.round((arrival - departure) / 60000) };
    });
    return { ...flight, segments, totalDurationMinutes: Math.round((Date.parse(segments[segments.length - 1].arrivalTime) - Date.parse(segments[0].departureTime)) / 60000) };
  });
  const firstDeparture = Date.parse(flights[0].segments[0].departureTime);
  const previousDeparture = Date.parse(booking.flights[0].segments[0].departureTime);
  const previousBoarding = booking.boardingTime ? Date.parse(booking.boardingTime) : NaN;
  const gap = Number.isFinite(previousBoarding) && previousBoarding < previousDeparture ? previousDeparture - previousBoarding : 45 * 60000;
  return { ...booking, flights, boardingTime: new Date(firstDeparture - gap).toISOString() };
}
