"use client";

import { useId } from "react";
import { ArrowUpRight, Clock3, Compass, MapPin, MessageSquareText, Plane } from "lucide-react";
import { demoTrackingFor, TRACKING_STATUSES } from "@/lib/airline/demo-tracking";
import { findAirport } from "@/lib/airline/data/airports";
import { cabinLabel, formatDateLong, formatTime } from "@/lib/airline/utils";
import type { BookingStatusSummary } from "@/lib/airline/types";

export function DemoTrackingPanel({ booking }: { booking: BookingStatusSummary }) {
  const gradientId = useId();
  const tracking = demoTrackingFor(booking);
  const flight = booking.flights[tracking?.flightIndex ?? 0];
  const segment = flight?.segments[tracking?.segmentIndex ?? 0];
  if (!segment) return null;
  const progress = tracking?.progress ?? 0;
  const fraction = progress / 100;
  const markerX = 40 + 720 * fraction;
  const markerY = 170 - 440 * fraction * (1 - fraction);
  const rotation = 45 + Math.atan2(-440 + 880 * fraction, 720) * 180 / Math.PI;
  const stamp = tracking?.updatedAt ?? booking.updatedAt;
  const scheduled = tracking?.source === 'schedule';
  const status = tracking ? TRACKING_STATUSES[tracking.status] : 'Not configured';
  const origin = findAirport(segment.originCode)?.city ?? segment.originCode;
  const destination = findAirport(segment.destinationCode)?.city ?? segment.destinationCode;

  return <section aria-label="Flight tracking" className="overflow-hidden rounded-[1.75rem] border border-slate-200 bg-white shadow-xl shadow-blue-950/5 dark:border-white/10 dark:bg-slate-950">
    <div className="relative isolate overflow-hidden bg-[#081c3b] p-5 text-white sm:p-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10" style={{ backgroundImage: 'radial-gradient(ellipse at 90% 10%, #187dc377, transparent 60%), radial-gradient(ellipse at 10% 100%, #123f8877, transparent 60%)' }} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><span className="flex size-11 items-center justify-center rounded-2xl border border-white/15 bg-white/10"><Plane size={22} /></span><div><p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-sky-200">Journey overview</p><h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Flight tracking</h2></div></div>
        <span className="rounded-full border border-amber-200/35 bg-amber-200/15 px-3 py-1.5 text-xs font-semibold text-amber-100">Sample tracking</span>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-sky-100/80">An editable sample itinerary. No airline reservation has been made, and no live aircraft feed is connected.</p>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="min-w-0"><p className="font-semibold">{segment.airline.name} · {segment.flightNumber}</p><p className="mt-1 text-xs text-sky-100/65">{cabinLabel(flight.cabin)}</p></div>
        <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold"><span className={`size-1.5 rounded-full ${tracking?.status === 'cancelled' ? 'bg-rose-300' : tracking?.status === 'delayed' ? 'bg-amber-300' : 'bg-sky-300'}`} />{status}</span>
      </div>
      <div className="relative mt-6 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] px-4 pt-5 sm:px-6">
        <div className="relative z-10 flex justify-between gap-4">
          <div className="min-w-0"><p className="text-[10px] uppercase tracking-[0.18em] text-sky-100/60">Departure</p><p className="mt-1 text-4xl font-semibold tracking-tight sm:text-5xl">{segment.originCode}</p><p className="mt-1 max-w-36 break-words text-xs text-sky-100/80">{origin}</p></div>
          <div className="min-w-0 text-right"><p className="text-[10px] uppercase tracking-[0.18em] text-sky-100/60">Arrival</p><p className="mt-1 text-4xl font-semibold tracking-tight sm:text-5xl">{segment.destinationCode}</p><p className="mt-1 max-w-36 break-words text-xs text-sky-100/80">{destination}</p></div>
        </div>
        <div aria-hidden="true" className="relative -mt-1 aspect-[800/210]">
          <svg viewBox="0 0 800 210" className="absolute inset-0 size-full" fill="none">
            <defs><linearGradient id={gradientId} x1="40" y1="170" x2="760" y2="170" gradientUnits="userSpaceOnUse"><stop stopColor="#38bdf8" /><stop offset="1" stopColor="#a5f3fc" /></linearGradient></defs>
            <path d="M0 210 Q400 -120 800 210 M0 180 Q400 -80 800 180 M160 210 Q400 -80 640 210 M260 210 Q400 -90 540 210" stroke="white" strokeOpacity=".045" />
            <path d="M40 170 Q400 -50 760 170" stroke="white" strokeOpacity=".2" strokeWidth="2" strokeDasharray="5 8" />
            <path d="M40 170 Q400 -50 760 170" pathLength="100" stroke={`url(#${gradientId})`} strokeWidth="4" strokeDasharray={`${progress} 100`} strokeLinecap="round" />
            <circle cx="40" cy="170" r="7" fill="#7dd3fc" /><circle cx="760" cy="170" r="7" fill="#7dd3fc" fillOpacity=".6" />
          </svg>
          <span className="absolute flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-sky-100/50 bg-sky-300 text-[#081c3b] shadow-[0_0_24px_#38bdf866] sm:size-11" style={{ left: `${markerX / 8}%`, top: `${markerY / 2.1}%` }}><Plane size={20} style={{ transform: `rotate(${rotation}deg)` }} /></span>
        </div>
        <div className="grid grid-cols-2 gap-4 border-t border-white/10 py-4 text-sm"><div><p className="font-semibold">{formatTime(segment.departureTime)}</p><p className="mt-1 text-[11px] text-sky-100/65">{formatDateLong(segment.departureTime)}</p></div><div className="text-right"><p className="font-semibold">{formatTime(segment.arrivalTime)}</p><p className="mt-1 text-[11px] text-sky-100/65">{formatDateLong(segment.arrivalTime)}</p></div></div>
      </div>
    </div>
    <div className="space-y-5 p-5 sm:p-8">
      <div><div className="mb-2 flex justify-between gap-3 text-sm"><span className="font-semibold">Route progress</span><span className="font-semibold text-blue-600 dark:text-sky-300">{progress}%</span></div><div role="progressbar" aria-label="Route progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-sky-400 transition-[width] duration-700 motion-reduce:transition-none" style={{ width: `${progress}%` }} /></div><p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{scheduled ? 'Based on the saved itinerary schedule' : 'Based on the saved tracking update'}</p></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="min-w-0 rounded-2xl bg-slate-50 p-4 dark:bg-white/5"><MapPin size={17} className="text-blue-600 dark:text-sky-300" /><p className="mt-3 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Location</p><p className="mt-1 break-words text-sm font-semibold">{tracking?.location || `${origin} → ${destination}`}</p></div>
        <div className="min-w-0 rounded-2xl bg-slate-50 p-4 dark:bg-white/5"><Compass size={17} className="text-blue-600 dark:text-sky-300" /><p className="mt-3 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Movement</p><p className="mt-1 text-sm font-semibold">{tracking?.speedKnots == null ? status : `${tracking.speedKnots} knots`}</p>{tracking?.heading != null && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Heading {tracking.heading}° <ArrowUpRight size={12} className="inline" /></p>}</div>
      </div>
      {tracking?.note && <div className="flex gap-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 dark:border-blue-400/15 dark:bg-blue-400/5"><MessageSquareText size={18} className="mt-0.5 shrink-0 text-blue-600 dark:text-sky-300" /><div className="min-w-0"><p className="text-xs font-semibold text-blue-700 dark:text-sky-300">Tracking update</p><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{tracking.note}</p></div></div>}
      {stamp && <p className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400"><Clock3 size={13} className="mt-0.5 shrink-0" />{scheduled ? 'Schedule preview updated' : 'Last saved'}: {new Date(stamp).toLocaleString()}</p>}
    </div>
  </section>;
}
