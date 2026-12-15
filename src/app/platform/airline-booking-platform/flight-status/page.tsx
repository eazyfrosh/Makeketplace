"use client";
import { TrackingLookup } from "@/components/airline/booking/tracking-lookup";
import { findBookingStatusByReference } from "@/lib/airline/services/bookings";
export default function FlightStatusPage() { return <TrackingLookup lookup={findBookingStatusByReference} />; }