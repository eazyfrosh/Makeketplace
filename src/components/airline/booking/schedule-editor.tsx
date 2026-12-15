"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/airline/ui/button";
import { updateItinerarySchedule } from "@/lib/airline/services/bookings";
import type { Booking } from "@/lib/airline/types";
import { computeExtrasTotal } from "@/lib/airline/data/extras-pricing";
import { formatCurrency } from "@/lib/airline/utils";

function localValue(iso: string) {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ScheduleEditor({ booking, onSaved }: { booking: Booking; onSaved: (booking: Booking) => void }) {
  const [editing, setEditing] = useState(false);
  const initial = () => booking.flights.map((flight) => flight.segments.map((segment) => ({ departureTime: localValue(segment.departureTime), arrivalTime: localValue(segment.arrivalTime) })));
  const [schedule, setSchedule] = useState(initial);
  const [amount, setAmount] = useState(String(booking.ticketPrice));
  const [routeLabels, setRouteLabels] = useState<string[]>(booking.flights.map((flight) => flight.itineraryRouteLabel ?? ""));
  const [cabins, setCabins] = useState<string[]>(booking.flights.map(flight => flight.cabin));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const values = schedule.map((flight) => flight.map((segment) => ({ departureTime: new Date(segment.departureTime).toISOString(), arrivalTime: new Date(segment.arrivalTime).toISOString() })));
      if (!amount.trim()) throw new Error("Enter the ticket amount.");
      const updated = await updateItinerarySchedule(booking.id, values, Number(amount), routeLabels, cabins);
      onSaved(updated);
      setEditing(false);
      toast.success("Itinerary changes saved.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save the dates and times."); }
    finally { setSaving(false); }
  }

  return <section className="mb-6 rounded-2xl border border-black/10 p-5 dark:border-white/10" aria-label="Edit itinerary dates, times and amount">
    <h2 className="font-semibold">Itinerary dates, times and amount</h2>
    <p className="mt-1 text-sm text-foreground/65">Update departure, arrival and ticket amount before downloading or emailing your itinerary.</p>
    {!editing ? <Button className="mt-4" variant="outline" onClick={() => { setSchedule(initial()); setAmount(String(booking.ticketPrice)); setRouteLabels(booking.flights.map((flight) => flight.itineraryRouteLabel ?? "")); setCabins(booking.flights.map(flight => flight.cabin)); setError(""); setEditing(true); }} data-tour="flight-edit">Edit dates, times and amount</Button> :
      <form onSubmit={save} className="mt-4 space-y-5">
        <fieldset disabled={saving} className="rounded-xl border border-black/10 p-4 dark:border-white/10">
          <legend className="px-1 text-sm font-semibold">Cabin class</legend>
          {booking.flights.map((flight, index) => <label key={flight.id} className="mb-3 block text-sm">Flight {index + 1} cabin class
            <select className="mt-2 min-h-11 w-full rounded-lg border bg-white px-3 dark:bg-slate-900" value={cabins[index]} onChange={event => setCabins(current => current.map((cabin, i) => i === index ? event.target.value : cabin))}>
              <option value="economy">Economy</option><option value="premium_economy">Premium Economy</option><option value="business">Business Class</option><option value="first">First Class</option>
            </select>
          </label>)}
        </fieldset>
        <p className="text-sm text-foreground/65">Times are shown in your device&apos;s timezone ({Intl.DateTimeFormat().resolvedOptions().timeZone}). Choose the correct arrival date for overnight flights.</p>
        <fieldset disabled={saving} className="rounded-xl border border-black/10 p-4 dark:border-white/10">
          <legend className="px-1 text-sm font-semibold">Amount</legend>
          <label className="block text-sm" htmlFor={`ticket-amount-${booking.id}`}>Ticket amount ({booking.currency})</label>
          <input id={`ticket-amount-${booking.id}`} type="number" min="0" max="100000000" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} className="mt-2 min-h-11 w-full min-w-0 rounded-lg border border-black/20 bg-transparent px-3 dark:border-white/20" />
          <p className="mt-2 text-sm text-foreground/65">Ticket amount covers all passengers. Selected extras: {formatCurrency(computeExtrasTotal(booking.extras), booking.currency)}.</p>
          <p className="mt-2 text-sm font-semibold">Total: {Number.isFinite(Number(amount)) && amount.trim() ? formatCurrency((Math.round(Number(amount) * 100) + Math.round(computeExtrasTotal(booking.extras) * 100)) / 100, booking.currency) : "Enter an amount"}</p>
        </fieldset>
        <fieldset disabled={saving} className="rounded-xl border border-black/10 p-4 dark:border-white/10">
          <legend className="px-1 text-sm font-semibold">Route wording</legend>
          <p className="mb-3 text-sm text-foreground/65">Choose the wording shown on your PDF itinerary and preview for each flight.</p>
          <div className="grid gap-3 sm:grid-cols-2">{booking.flights.map((flight, index) => <label key={flight.id || index} className="min-w-0 text-sm"><span className="mb-2 block">Flight {index + 1}: {flight.segments[0].originCode} → {flight.segments[flight.segments.length - 1].destinationCode}</span><select className="min-h-11 w-full rounded-lg border border-black/20 bg-white px-3 dark:border-white/20 dark:bg-slate-900" value={routeLabels[index]} onChange={(event) => setRouteLabels((labels) => labels.map((label, position) => position === index ? event.target.value : label))}><option value="">Automatic (from flight details)</option><option value="Non-stop">Non-stop</option><option value="1 stop">1 stop</option><option value="Layover">Layover</option></select></label>)}</div>
        </fieldset>
        {booking.flights.map((flight, flightIndex) => flight.segments.map((segment, segmentIndex) => <fieldset key={`${flightIndex}-${segmentIndex}`} disabled={saving} className="rounded-xl border border-black/10 p-4 dark:border-white/10">
          <legend className="px-1 text-sm font-semibold">Flight {flightIndex + 1}, leg {segmentIndex + 1}: {segment.originCode} → {segment.destinationCode}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {(["departureTime", "arrivalTime"] as const).map((field) => <label className="min-w-0 text-sm" key={field}>
              <span className="mb-2 block">{field === "departureTime" ? "Departure date and time" : "Arrival date and time"}</span>
              <input required type="datetime-local" className="min-h-11 w-full min-w-0 rounded-lg border border-black/20 bg-transparent px-3 dark:border-white/20" value={schedule[flightIndex][segmentIndex][field]} onChange={(event) => setSchedule((current) => current.map((items, index) => index !== flightIndex ? items : items.map((item, leg) => leg !== segmentIndex ? item : { ...item, [field]: event.target.value })))} />
            </label>)}
          </div>
        </fieldset>))}
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button><Button type="button" variant="outline" disabled={saving} onClick={() => setEditing(false)}>Cancel</Button></div>
      </form>}
  </section>;
}
