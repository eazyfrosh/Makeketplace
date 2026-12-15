"use client";

import { useState } from "react";
import { MapPin, Plane } from "lucide-react";
import { demoTrackingFor, TRACKING_STATUSES } from "@/lib/airline/demo-tracking";
import type { BookingStatusSummary } from "@/lib/airline/types";

export function DemoTrackingPanel({ booking }: { booking: BookingStatusSummary }) {
  const tracking = demoTrackingFor(booking);
  const [showMap, setShowMap] = useState(false);
  const flight = booking.flights[tracking?.flightIndex ?? 0];
  const segment = flight?.segments[tracking?.segmentIndex ?? 0];
  if (!segment) return null;
  const progress = tracking?.progress ?? 0;
  const latitude = tracking?.latitude, longitude = tracking?.longitude;
  const hasPosition = typeof latitude === "number" && typeof longitude === "number";
  const stamp = tracking?.updatedAt ?? booking.updatedAt;
  const map = hasPosition ? `https://www.openstreetmap.org/export/embed.html?${new URLSearchParams({ bbox: [Math.max(-180, longitude - 2), Math.max(-90, latitude - 2), Math.min(180, longitude + 2), Math.min(90, latitude + 2)].join(","), layer: "mapnik", marker: `${latitude},${longitude}` })}` : "";

  return <section aria-label="Demo flight tracking" className="overflow-hidden rounded-2xl border border-brand-500/25 bg-brand-50/50 dark:bg-brand-500/5">
    <div className="border-b border-brand-500/15 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Plane size={20} />Demo flight tracking</h2>
        <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-amber-200">Simulation · {tracking?.source === 'schedule' ? 'schedule-based' : 'manually updated'}</span>
      </div>
      <p className="mt-2 text-sm text-foreground/65">This shows the saved EazyTool itinerary and editable demo updates. It is not real aircraft telemetry.</p>
      <p className="mt-3 text-sm font-semibold">{segment.airline.name} · {segment.flightNumber} · {segment.originCode} → {segment.destinationCode}</p>
      {stamp && <p className="mt-1 text-xs text-foreground/65">{tracking?.source === 'schedule' ? 'Schedule preview updated' : 'Last saved'}: {new Date(stamp).toLocaleString()}</p>}
    </div>
    <div className="p-5">
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[['Demo status', tracking ? TRACKING_STATUSES[tracking.status] : 'Not configured'], ['Location', tracking?.location || 'Not set'], ['Altitude', tracking?.altitudeFeet == null ? 'Not set' : `${tracking.altitudeFeet.toLocaleString()} ft`], ['Ground speed', tracking?.speedKnots == null ? 'Not set' : `${tracking.speedKnots} knots`]].map(([label, value]) => <div key={label} className="min-w-0 rounded-xl border border-brand-500/10 bg-white/60 p-3 dark:bg-white/5"><p className="text-xs text-foreground/65">{label}</p><p className="mt-1 break-words text-sm font-semibold">{value}</p></div>)}
      </div>
      <div className="rounded-xl border border-brand-500/15 bg-white/60 px-5 py-5 dark:bg-white/5">
        <div className="flex justify-between text-sm font-semibold"><span>{segment.originCode}</span><span>{segment.destinationCode}</span></div>
        <div className="relative mx-3 mb-4 mt-5 h-1 rounded-full bg-brand-500/20" aria-label={`Demo route progress: ${progress}%`}>
          <div className="h-full rounded-full bg-brand-500" style={{ width: `${progress}%` }} />
          <span className="absolute top-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-brand-500/30 bg-white text-brand-600 shadow-sm dark:bg-slate-900 dark:text-brand-300" style={{ left: `${progress}%` }}><Plane size={18} className="rotate-45" /></span>
        </div>
        <p className="text-center text-xs text-foreground/65">{progress}% demo route progress{tracking?.heading == null ? "" : ` · Heading ${tracking.heading}°`}</p>
      </div>
      {tracking?.note && <p className="mt-4 whitespace-pre-wrap break-words rounded-xl border p-3 text-sm">{tracking.note}</p>}
      <div className="mt-4">
        {hasPosition ? <>
          <p className="mb-2 flex items-center gap-2 text-sm"><MapPin size={16} />Demo position: {latitude.toFixed(4)}, {longitude.toFixed(4)}</p>
          {!showMap ? <button type="button" onClick={() => setShowMap(true)} className="min-h-11 rounded-xl border border-brand-500/25 px-4 py-2 text-sm font-medium">Show map</button> : <>
            <iframe title="Demo position map" src={map} loading="lazy" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups" className="h-64 w-full rounded-xl border" />
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="mt-2 block text-xs underline">Map data © OpenStreetMap contributors</a>
          </>}
        </> : <p className="text-sm text-foreground/65">A map position has not been set for this flight leg.</p>}
      </div>
    </div>
  </section>;
}
