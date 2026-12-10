"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { searchWebsiteGuides } from "@/lib/guides/catalog";

export function HelpCenter() {
  const [query, setQuery] = React.useState("");
  const guides = searchWebsiteGuides(query);
  return <div>
    <div className="relative mt-8 max-w-xl"><Search className="pointer-events-none absolute left-3 top-3 size-5 text-muted-foreground" /><Input className="h-12 pl-11" aria-label="Search step-by-step guides" placeholder="Try: create a website, send email, wallet…" value={query} onChange={event => setQuery(event.target.value)} /></div>
    <p role="status" className="mt-4 text-sm text-muted-foreground">{guides.length} {guides.length === 1 ? "guide" : "guides"} found</p>
    {(["Start here", "Services", "Your account"] as const).map(category => {
      const group = guides.filter(guide => guide.category === category);
      if (!group.length) return null;
      return <section key={category} className="mt-9" aria-label={`${category} guides`}><h2 className="text-xl font-semibold">{category}</h2><div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{group.map(guide => <Link key={guide.id} href={`/help/${guide.id}`} className="group flex min-w-0 flex-col rounded-2xl border bg-card p-5 transition hover:border-primary/40 hover:bg-primary/[0.04] focus-visible:outline-2 focus-visible:outline-primary"><BookOpen className="size-5 text-primary" /><h3 className="mt-4 text-base font-semibold">{guide.title}</h3><p className="mt-2 flex-1 text-sm leading-6 text-muted-foreground">{guide.description}</p><span className="mt-5 flex items-center justify-between gap-2 text-sm font-medium text-primary">{guide.steps.length} simple steps<ArrowRight className="size-4" /></span></Link>)}</div></section>;
    })}
    {!guides.length && <div className="mt-8 rounded-2xl border border-dashed p-6"><h2 className="font-semibold">No guides match that search</h2><p className="mt-2 text-sm text-muted-foreground">Try a service name or a shorter phrase.</p><Button className="mt-4" variant="secondary" onClick={() => setQuery("")}>Show all guides</Button></div>}
    <div className="mt-10 rounded-2xl border bg-muted/40 p-5 text-sm leading-6"><p className="font-medium">Need someone to help?</p><p className="mt-1 text-muted-foreground">Use the live chat button or contact support with the service name and the step you need help with.</p><Link href="/contact" className="mt-3 inline-flex items-center gap-2 font-semibold text-primary">Contact support<ArrowRight className="size-4" /></Link></div>
  </div>;
}
