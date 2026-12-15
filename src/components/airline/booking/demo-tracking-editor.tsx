"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/airline/ui/button";
import { demoTrackingFor, publicBookingStatus, skyBookTrackingUrl, TRACKING_STATUSES } from "@/lib/airline/demo-tracking";
import { updateDemoTracking } from "@/lib/airline/services/bookings";
import type { Booking } from "@/lib/airline/types";
import { DemoTrackingPanel } from "./demo-tracking-panel";

function localTime(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
function initial(booking: Booking) {
  const saved = demoTrackingFor(booking);
  return { leg: `${saved?.flightIndex ?? 0}:${saved?.segmentIndex ?? 0}`, status: saved?.status ?? 'scheduled', location: saved?.location ?? '', latitude: saved?.latitude?.toString() ?? '', longitude: saved?.longitude?.toString() ?? '', altitudeFeet: saved?.altitudeFeet?.toString() ?? '', speedKnots: saved?.speedKnots?.toString() ?? '', heading: saved?.heading?.toString() ?? '', progress: saved?.progress ?? 0, note: saved?.note ?? '', gate: booking.gate ?? '', terminal: booking.terminal ?? '', boardingTime: localTime(booking.boardingTime) };
}
const inputClass = "mt-1 min-h-11 w-full min-w-0 rounded-lg border border-black/20 bg-white px-3 py-2 text-sm dark:border-white/20 dark:bg-slate-900";

export function DemoTrackingEditor({ booking, onSaved }: { booking: Booking; onSaved: (booking: Booking) => void }) {
  const [editing, setEditing] = useState(false), [saving, setSaving] = useState(false), [error, setError] = useState('');
  const [draft, setDraft] = useState(() => initial(booking));
  async function save(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError('');
    try {
      const [flightIndex, segmentIndex] = draft.leg.split(':').map(Number);
      const optionalNumber = (value: string) => value.trim() === '' ? null : Number(value);
      const updated = await updateDemoTracking(booking.id, { mode: 'demo', flightIndex, segmentIndex, status: draft.status, location: draft.location,
        latitude: optionalNumber(draft.latitude), longitude: optionalNumber(draft.longitude), altitudeFeet: optionalNumber(draft.altitudeFeet), speedKnots: optionalNumber(draft.speedKnots), heading: optionalNumber(draft.heading), progress: draft.progress, note: draft.note,
        gate: draft.gate, terminal: draft.terminal, boardingTime: draft.boardingTime ? new Date(draft.boardingTime).toISOString() : '' });
      onSaved(updated); setEditing(false); toast.success('Demo tracking saved. SkyBook will show these itinerary updates.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Demo tracking could not be saved.'); }
    finally { setSaving(false); }
  }
  return <section className="mb-6 space-y-4" aria-label="Edit demo flight tracking">
    <DemoTrackingPanel booking={publicBookingStatus(booking)} />
    <div className="flex flex-wrap gap-3">
      <Button type="button" variant="outline" onClick={() => { setDraft(initial(booking)); setEditing(true); setError(''); }}>Edit demo tracking</Button>
      <a href={skyBookTrackingUrl(booking.bookingReference)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-xl border px-4 py-2 text-sm font-medium">Open tracking on SkyBook ↗</a>
    </div>
    {editing && <form onSubmit={save} className="rounded-2xl border p-5">
      <h2 className="font-semibold">Update this itinerary&apos;s demo position</h2>
      <p className="mt-2 text-sm text-foreground/65">Flight details come from the itinerary above. These status and position fields are simulated and public on SkyBook.</p>
      <fieldset disabled={saving} className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="min-w-0 text-sm">Flight leg<select className={inputClass} value={draft.leg} onChange={event => setDraft({ ...draft, leg: event.target.value })}>{booking.flights.flatMap((flight, fi) => flight.segments.map((segment, si) => <option key={`${fi}:${si}`} value={`${fi}:${si}`}>{segment.flightNumber}: {segment.originCode} → {segment.destinationCode}</option>))}</select></label>
        <label className="text-sm">Demo flight status<select className={inputClass} value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value as typeof draft.status })}>{Object.entries(TRACKING_STATUSES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="text-sm sm:col-span-2">Location label<input className={inputClass} maxLength={120} value={draft.location} placeholder="e.g. Over the Atlantic Ocean" onChange={event => setDraft({ ...draft, location: event.target.value })} /></label>
        {([['latitude', 'Latitude', -90, 90], ['longitude', 'Longitude', -180, 180], ['altitudeFeet', 'Altitude (feet)', 0, 60000], ['speedKnots', 'Ground speed (knots)', 0, 1500], ['heading', 'Heading (degrees)', 0, 360]] as const).map(([field, label, min, max]) => <label key={field} className="min-w-0 text-sm">{label}<input className={inputClass} type="number" step="any" min={min} max={max} value={draft[field]} onChange={event => setDraft({ ...draft, [field]: event.target.value })} /></label>)}
        <label className="text-sm">Demo route progress: {draft.progress}%<input aria-label="Demo route progress" className="mt-4 w-full accent-blue-600" type="range" min={0} max={100} value={draft.progress} onChange={event => setDraft({ ...draft, progress: Number(event.target.value) })} /></label>
        <label className="text-sm">Gate<input className={inputClass} maxLength={30} value={draft.gate} onChange={event => setDraft({ ...draft, gate: event.target.value })} /></label>
        <label className="text-sm">Terminal<input className={inputClass} maxLength={30} value={draft.terminal} onChange={event => setDraft({ ...draft, terminal: event.target.value })} /></label>
        <label className="min-w-0 text-sm sm:col-span-2">Boarding date and time<input type="datetime-local" className={inputClass} value={draft.boardingTime} onChange={event => setDraft({ ...draft, boardingTime: event.target.value })} /></label>
        <label className="text-sm sm:col-span-2">Public demo update<textarea className={inputClass} maxLength={500} value={draft.note} rows={3} onChange={event => setDraft({ ...draft, note: event.target.value })} /></label>
      </fieldset>
      {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2"><Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save demo tracking'}</Button><Button type="button" variant="outline" disabled={saving} onClick={() => setEditing(false)}>Cancel</Button></div>
    </form>}
  </section>;
}
