"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plane, RefreshCw, Search } from "lucide-react";
import type { BookingStatusSummary } from "@/lib/airline/types";
import { cabinLabel, formatDateLong, formatTime } from "@/lib/airline/utils";
import { findAirport } from "@/lib/airline/data/airports";
import { bookingStatusLabel } from "@/lib/airline/data/booking-status";
import { DemoTrackingPanel } from "./demo-tracking-panel";

export function TrackingLookup({ lookup }: { lookup: (reference: string) => Promise<BookingStatusSummary | null> }) {
  const [reference, setReference] = useState(''), [active, setActive] = useState('');
  const [result, setResult] = useState<BookingStatusSummary | null | undefined>();
  const [loading, setLoading] = useState(false), [error, setError] = useState(''), [checked, setChecked] = useState('');
  const generation = useRef(0), inFlight = useRef(false);
  const search = useCallback(async (value: string, background = false) => {
    const ref = value.trim().toUpperCase();
    if (!/^[A-Z0-9-]{4,32}$/.test(ref)) { generation.current++; inFlight.current = false; setLoading(false); setResult(undefined); setActive(''); setError('Enter a valid booking code.'); return; }
    if (background && inFlight.current) return;
    const request = ++generation.current;
    inFlight.current = true; setLoading(true); setError('');
    if (!background) { setResult(undefined); setActive(ref); }
    try {
      const booking = await lookup(ref);
      if (request !== generation.current) return;
      setResult(booking); setChecked(new Date().toLocaleTimeString());
    } catch {
      if (request === generation.current) setError(background ? 'The update could not be checked. The last saved details are still shown; try Refresh.' : 'Tracking is temporarily unavailable. Please try again.');
    } finally { if (request === generation.current) { inFlight.current = false; setLoading(false); } }
  }, [lookup]);
  useEffect(() => {
    const requests = generation;
    const ref = new URLSearchParams(window.location.search).get('reference');
    if (ref) { setReference(ref.toUpperCase()); void search(ref); }
    return () => { requests.current++; };
  }, [search]);
  const hasResult = Boolean(result);
  useEffect(() => {
    if (!active || !hasResult) return;
    const refresh = () => { if (document.visibilityState === 'visible') void search(active, true); };
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [active, hasResult, search]);

  return <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
    <div className="mb-8 text-center"><span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100 dark:bg-blue-400/10 dark:text-sky-300 dark:ring-blue-400/20"><Plane size={26} /></span><p className="mt-5 text-[10px] font-semibold uppercase tracking-[0.24em] text-blue-600 dark:text-sky-300">Your journey, at a glance</p><h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Track your flight itinerary</h1><p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-foreground/65">One booking code for your route, schedule and saved tracking updates.</p></div>
    <form onSubmit={event => { event.preventDefault(); void search(reference); }} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-lg shadow-blue-950/5 dark:border-white/10 dark:bg-slate-900/60 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end"><label className="min-w-0 flex-1 text-xs font-semibold text-foreground/70">Booking code<input className="mt-2 min-h-14 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 font-mono text-base uppercase tracking-wider outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 dark:border-white/15 dark:bg-slate-950" placeholder="e.g. AB12CD" autoComplete="off" maxLength={32} value={reference} onChange={event => setReference(event.target.value.toUpperCase())} /></label><button type="submit" disabled={loading} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-blue-600 px-6 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700 disabled:opacity-60"><Search size={17} />{loading ? 'Checking…' : 'Track itinerary'}</button></div>
      {error && <p role="alert" className="mt-3 text-sm text-amber-700 dark:text-amber-200">{error}</p>}
    </form>
    {result === null && <div role="status" className="mt-5 rounded-2xl border p-8 text-center"><h2 className="font-semibold">Booking not found</h2><p className="mt-2 text-sm text-foreground/65">Check the code and make sure the itinerary was saved in EazyTool.</p></div>}
    {result && <div className="mt-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900/60 sm:p-6"><div><p className="text-[10px] font-medium uppercase tracking-widest text-foreground/55">Booking code</p><p className="mt-1 break-all font-mono text-2xl font-semibold tracking-widest">{result.bookingReference}</p><p className="mt-2 inline-flex rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 dark:bg-blue-400/10 dark:text-sky-300">Booking: {bookingStatusLabel(result.status)}</p></div><div className="sm:text-right"><button type="button" onClick={() => void search(active, true)} disabled={loading} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-medium transition hover:bg-slate-50 disabled:opacity-60 dark:border-white/15 dark:hover:bg-white/5"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} />Refresh</button><p className="mt-2 text-[11px] text-foreground/55">Checks every 30 seconds{checked ? ` · Checked ${checked}` : ''}</p></div></div>
      <DemoTrackingPanel booking={result} />
      {result.flights.map((flight, fi) => <section key={flight.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900/60 sm:p-6">
        <div className="mb-4 flex flex-wrap justify-between gap-2"><h2 className="font-semibold">Flight {fi + 1}: {flight.segments[0].originCode} → {flight.segments.at(-1)?.destinationCode}</h2><span className="rounded-full bg-brand-500/10 px-3 py-1 text-sm font-medium">{cabinLabel(flight.cabin)}</span></div>
        {flight.segments.map(segment => <div key={segment.id} className="mb-3 rounded-2xl border border-slate-100 bg-slate-50/60 p-4 dark:border-white/5 dark:bg-white/[0.02]">
          <p className="text-sm font-semibold">{segment.airline.name} · {segment.flightNumber}</p><p className="mt-1 text-xs text-foreground/65">{segment.aircraft}</p>
          <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2"><div><p className="text-lg font-bold">{formatTime(segment.departureTime)}</p><p className="font-semibold">{segment.originCode}</p><p className="text-xs text-foreground/65">{findAirport(segment.originCode)?.city}</p><p className="mt-1 text-xs">{formatDateLong(segment.departureTime)}</p></div><Plane size={18} className="text-brand-500" /><div className="text-right"><p className="text-lg font-bold">{formatTime(segment.arrivalTime)}</p><p className="font-semibold">{segment.destinationCode}</p><p className="text-xs text-foreground/65">{findAirport(segment.destinationCode)?.city}</p><p className="mt-1 text-xs">{formatDateLong(segment.arrivalTime)}</p></div></div>
        </div>)}
        <p className="mt-3 text-sm text-foreground/65">{flight.itineraryRouteLabel || (flight.stops === 0 ? 'Non-stop' : `${flight.stops} stop${flight.stops === 1 ? '' : 's'}`)} · {Math.floor(flight.totalDurationMinutes / 60)}h {flight.totalDurationMinutes % 60}m</p>
      </section>)}
      {(result.gate || result.terminal || result.boardingTime) && <section className="rounded-3xl border border-slate-200 bg-white p-5 text-sm shadow-sm dark:border-white/10 dark:bg-slate-900/60 sm:p-6"><h2 className="font-semibold">Boarding details</h2><div className="mt-3 flex flex-wrap gap-4">{result.terminal && <span>Terminal {result.terminal}</span>}{result.gate && <span>Gate {result.gate}</span>}{result.boardingTime && <span>Boarding: {formatDateLong(result.boardingTime)} · {formatTime(result.boardingTime)}</span>}</div></section>}
    </div>}
  </div>;
}
