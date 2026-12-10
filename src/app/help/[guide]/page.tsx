import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { websiteGuides, getWebsiteGuide } from "@/lib/guides/catalog";
import { GuideSteps } from "@/components/guides/guide-steps";

export function generateStaticParams() { return websiteGuides.map(guide => ({ guide: guide.id })); }
export async function generateMetadata({ params }: { params: Promise<{ guide: string }> }): Promise<Metadata> {
  const item = getWebsiteGuide((await params).guide);
  return item ? { title: `${item.title} — Guide`, description: item.description, alternates: { canonical: `/help/${item.id}` } } : {};
}
export default async function GuidePage({ params }: { params: Promise<{ guide: string }> }) {
  const guide = getWebsiteGuide((await params).guide);
  if (!guide) notFound();
  return <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14"><Link href="/help" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary"><ArrowLeft className="size-4" />All guides</Link><p className="mt-5 text-xs font-semibold uppercase tracking-wider text-primary">{guide.category} · Step-by-step guide</p><h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{guide.title}</h1><p className="mt-4 leading-7 text-muted-foreground">{guide.description}</p><div className="mt-7 rounded-3xl border bg-card p-4 sm:p-6"><GuideSteps key={guide.id} guide={guide} /></div></div>;
}
