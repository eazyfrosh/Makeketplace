"use client";

import * as React from "react";
import { ArrowRight, Banknote, CandlestickChart, ChevronDown, CircleAlert, Clock3, CreditCard, Headphones, House, Mail, MapPin, MessageCircle, Search, ShieldCheck, Smartphone, Sparkles, Wallet } from "lucide-react";
import type { SupportSite } from "@/lib/support-sites/types";

function SearchBox({ site, query, setQuery, dark = false }: { site: SupportSite; query: string; setQuery: (value: string) => void; dark?: boolean }) {
  const results = query.trim() ? [...site.articles.map((a) => ({ title: a.title, body: a.content, kind: "Article" })), ...site.faqs.map((f) => ({ title: f.question, body: f.answer, kind: "FAQ" }))].filter((item) => `${item.title} ${item.body}`.toLowerCase().includes(query.toLowerCase())).slice(0, 6) : [];
  return <div className="relative mx-auto mt-7 max-w-2xl"><Search className={`absolute left-5 top-1/2 size-5 -translate-y-1/2 ${dark ? "text-white/40" : "opacity-40"}`} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={site.searchPlaceholder} style={{ borderRadius: `${site.branding.radius}px` }} className={`w-full border px-14 py-4 shadow-xl outline-none ${dark ? "border-white/10 bg-white/10 text-white placeholder:text-white/40" : "border-black/10 bg-white text-slate-900"}`} />{query && <div style={{ borderRadius: `${site.branding.radius}px` }} className="absolute inset-x-0 top-full z-20 mt-2 bg-white p-2 text-left text-slate-900 shadow-2xl">{results.length ? results.map((r) => <div key={`${r.kind}-${r.title}`} className="rounded-lg p-3 hover:bg-slate-50"><span className="text-xs text-slate-400">{r.kind}</span><div className="font-medium">{r.title}</div></div>) : <p className="p-3 text-sm text-slate-500">No results found.</p>}</div>}</div>;
}

const companyLogoPaths: Record<string, string> = {
  "aura-fintech": "/support-templates/logos/apple.svg",
  "orbit-crypto-saas": "/support-templates/logos/binance.svg",
  cartwise: "/support-templates/logos/bitcoin.svg",
  routecare: "/support-templates/logos/byd.svg",
  "clarity-docs": "/support-templates/logos/bitso.svg",
  "summit-corporate": "/support-templates/logos/changelly.svg",
  plainhelp: "/support-templates/logos/cashapp.svg",
  nightshift: "/support-templates/logos/blockchain.svg",
  "wells-fargo-help": "/support-templates/logos/wells-fargo.svg",
};

function Header({ site, dark = false, corporate = false, apple = false, binance = false }: { site: SupportSite; dark?: boolean; corporate?: boolean; apple?: boolean; binance?: boolean }) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const binanceItems = ["Buy Crypto", "Markets", "Trade", "Futures", "Earn", "Square", "More"];
  const appleItems = ["Store", "Mac", "iPad", "iPhone", "Watch", "Vision", "AirPods", "Entertainment", "Accessories", "Support"];
  const mobileItems = binance ? [...binanceItems, "Search", "Log In"] : apple ? appleItems : [corporate ? "About" : "Home", corporate ? "Contact Us" : "Help Center", corporate ? "News" : "Guides", ...(corporate ? [] : ["FAQs"])];
  const logoSrc = site.branding.logoUrl || companyLogoPaths[site.templateId];
  const borderClass = dark ? "border-white/10" : "border-black/10";
  return <>
    <header className={`relative flex items-center justify-between border-b px-4 py-4 sm:px-6 sm:py-5 lg:px-10 ${borderClass}`}>
      <div className="flex min-w-0 items-center gap-3 font-semibold tracking-tight"><div className="min-w-0 shrink"><a href="#home" aria-label={`${site.branding.businessName} home`} className="block"><span className="sr-only">{site.branding.businessName}</span>{logoSrc ? <img src={logoSrc} alt={`${site.branding.businessName} logo`} className={`h-8 w-auto max-w-[8rem] rounded object-contain object-left sm:h-9 sm:max-w-40 ${site.templateId === "summit-corporate" ? "sm:h-12 sm:max-w-56" : ""}`} /> : <span style={{ background: site.branding.primary, borderRadius: `${site.branding.radius}px` }} className="flex size-9 items-center justify-center text-white"><Headphones className="size-4" /></span>}</a></div></div>
      <nav className="hidden items-center gap-5 text-xs md:flex">{binance ? <>{binanceItems.map((item) => <span key={item} className="whitespace-nowrap">{item}</span>)}<span className="whitespace-nowrap">⌕ Search</span><span className="whitespace-nowrap">Log In</span><span className="rounded-md bg-[#f0b90b] px-3 py-2 font-semibold text-[#181a20]">Sign Up</span></> : apple ? appleItems.map((item) => <span key={item} className="whitespace-nowrap">{item}</span>) : <><span>{corporate ? "About" : "Home"}</span><span>{corporate ? "Contact Us" : "Help Center"}</span><span>{corporate ? "News" : "Guides"}</span>{!corporate && <span>FAQs</span>}</>}</nav>
      <button type="button" onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen} aria-label="Toggle navigation menu" className="inline-flex min-h-10 items-center rounded-full border px-3 py-2 text-sm md:hidden">{menuOpen ? "Close" : "Menu"}</button>
    </header>
    {menuOpen && <nav className={`border-b px-4 py-3 text-sm md:hidden ${borderClass}`} aria-label="Mobile navigation"><div className="grid gap-1">{mobileItems.map((item) => <a key={item} href={`#${item.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`} onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2 hover:bg-black/5 dark:hover:bg-white/10">{item}</a>)}{binance && <a href="#signup" onClick={() => setMenuOpen(false)} className="rounded-md bg-[#f0b90b] px-3 py-2 font-semibold text-[#181a20]">Sign Up</a>}</div></nav>}
  </>;
}

function GenericPreview({ site, compact }: { site: SupportSite; compact: boolean }) {
  const [query, setQuery] = React.useState("");
  const [openFaq, setOpenFaq] = React.useState<string | null>(null);
  const enabled = (id: SupportSite["sections"][number]["id"]) => site.sections.find((s) => s.id === id)?.enabled;
  return <><Header site={site} /><section className={`${compact ? "px-4 py-8" : "px-6 py-16 lg:px-10 lg:py-20"} text-center`} style={{ background: `linear-gradient(135deg, ${site.branding.primary}18, ${site.branding.secondary}22)` }}><span className="text-xs font-semibold uppercase tracking-[0.22em] opacity-60">Support center</span><h1 className={`${compact ? "mt-2 text-2xl" : "mt-3 text-4xl md:text-5xl"} font-semibold tracking-tight`}>{site.heroTitle}</h1><p className="mx-auto mt-3 max-w-xl opacity-65">{site.heroSubtitle}</p>{enabled("search") && <SearchBox site={site} query={query} setQuery={setQuery} />}</section><main className={`${compact ? "space-y-8 px-4 py-8" : "mx-auto max-w-6xl space-y-16 px-6 py-14 lg:px-10"}`}>{enabled("topics") && <section><SectionLabel site={site}>Popular topics</SectionLabel><h2 className="mt-1 text-2xl font-semibold">Start with a topic</h2><div className={`mt-5 grid gap-3 ${compact ? "grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"}`}>{site.categories.map((category, i) => <div key={category} style={{ borderRadius: `${site.branding.radius}px` }} className="border border-current/10 p-4"><span style={{ color: site.branding.primary }} className="text-sm font-semibold">0{i + 1}</span><h3 className="mt-3 font-medium">{category}</h3><p className="mt-1 text-sm opacity-55">Helpful guides and answers</p></div>)}</div></section>}{enabled("knowledge") && <ArticleList site={site} compact={compact} />}{enabled("faq") && <section><SectionLabel site={site}>Quick answers</SectionLabel><h2 className="mt-1 text-2xl font-semibold">Frequently asked questions</h2><div className="mt-5 space-y-2">{site.faqs.map((faq) => <button key={faq.id} type="button" onClick={() => setOpenFaq(openFaq === faq.id ? null : faq.id)} style={{ borderRadius: `${site.branding.radius}px` }} className="w-full border border-current/10 p-4 text-left"><span className="flex items-center justify-between gap-3 font-medium">{faq.question}<ChevronDown className={`size-4 transition-transform ${openFaq === faq.id ? "rotate-180" : ""}`} /></span>{openFaq === faq.id && <p className="mt-3 text-sm leading-6 opacity-60">{faq.answer}</p>}</button>)}</div></section>}{enabled("contact") && <ContactBlock site={site} />}{enabled("hours") && <div className="flex items-center gap-3 text-sm opacity-60"><Clock3 className="size-4" />{site.contact.businessHours}</div>}</main><Footer site={site} /></>;
}

function SectionLabel({ site, children }: { site: SupportSite; children: React.ReactNode }) { return <span className="text-sm font-medium" style={{ color: site.branding.primary }}>{children}</span>; }
function ArticleList({ site, compact }: { site: SupportSite; compact: boolean }) { return <section><SectionLabel site={site}>Knowledge base</SectionLabel><h2 className="mt-1 text-2xl font-semibold">Latest guides</h2><div className="mt-5 divide-y divide-current/10">{site.articles.slice(0, compact ? 3 : 5).map((article) => <article key={article.id} className="flex items-center justify-between gap-4 py-4"><div><span className="text-xs opacity-45">{article.category}</span><h3 className="font-medium">{article.title}</h3><p className="mt-1 text-sm opacity-55">{article.description}</p></div><ArrowRight className="size-4 opacity-35" /></article>)}</div></section>; }
function ContactBlock({ site }: { site: SupportSite }) { return <section style={{ borderRadius: `${site.branding.radius}px`, background: site.branding.primary, color: "white" }} className="flex flex-col justify-between gap-6 p-8 md:flex-row md:items-center"><div><h2 className="text-2xl font-semibold">Still need a hand?</h2><p className="mt-2 opacity-75">Our support team is ready to help.</p></div><div className="flex flex-wrap gap-2">{site.contact.enabled.email && <a href={`mailto:${site.contact.email}`} className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-slate-900"><Mail className="size-4" /> Send email</a>}{site.contact.enabled.liveChat && <a href={site.contact.liveChatUrl || "#ticket"} className="inline-flex items-center gap-2 rounded-full border border-white/30 px-4 py-2 text-sm font-medium"><MessageCircle className="size-4" /> Start live chat</a>}</div></section>; }
function Footer({ site }: { site: SupportSite }) { return <footer className="flex flex-col justify-between gap-3 border-t border-current/10 px-6 py-8 text-sm opacity-60 lg:px-10 sm:flex-row"><span>© {new Date().getFullYear()} {site.branding.businessName}</span><span className="inline-flex items-center gap-1"><ShieldCheck className="size-4" /> We never ask for passwords or security codes.</span></footer>; }

function AppleDeviceImage({ category }: { category: string }) {
  const label = category.toLowerCase();
  const src = label.includes("iphone") ? "/support-templates/apple-devices/iphone.jpg" : label.includes("ipad") ? "/support-templates/apple-devices/ipad.jpg" : label.includes("watch") ? "/support-templates/apple-devices/watch.jpg" : label.includes("mac") ? "/support-templates/apple-devices/mac.jpg" : label.includes("airpod") ? "/support-templates/apple-devices/airpods.jpg" : label.includes("vision") ? "/support-templates/apple-devices/vision-pro.jpg" : "/support-templates/apple-devices/iphone.jpg";
  return <img src={src} alt={`${category} device`} className="size-16 object-contain mix-blend-multiply" />;
}

function AppleLayout({ site }: { site: SupportSite }) { const [query, setQuery] = React.useState(""); return <><Header site={site} apple /><section className="px-4 py-12 text-center sm:px-6 sm:py-16 lg:py-24"><h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">{site.heroTitle}</h1><p className="mx-auto mt-4 max-w-xl text-lg opacity-70">{site.heroSubtitle}</p><SearchBox site={site} query={query} setQuery={setQuery} /></section><main className="mx-auto max-w-6xl space-y-14 px-4 py-8 sm:space-y-20 sm:px-6 sm:py-10 lg:px-10"><section><h2 className="text-center text-3xl font-semibold">Get Support</h2><div className="mt-8 grid grid-cols-2 gap-4 sm:mt-10 sm:grid-cols-3 sm:gap-8 lg:grid-cols-6">{site.categories.map((category) => <div key={category} className="group text-center"><div style={{ background: `${site.branding.primary}12`, color: site.branding.primary }} className="mx-auto flex size-20 items-center justify-center overflow-hidden rounded-3xl transition-transform group-hover:-translate-y-1"><AppleDeviceImage category={category} /></div><p className="mt-3 text-sm font-medium">{category}</p></div>)}</div></section><section><h2 className="text-3xl font-semibold">Popular Topics</h2><div className="mt-7 grid gap-4 md:grid-cols-2">{site.articles.slice(0, 6).map((article) => <div key={article.id} className="rounded-2xl bg-[#f5f5f7] p-6"><h3 className="font-semibold">{article.title}</h3><p className="mt-2 text-sm opacity-70">{article.description}</p><button className="mt-5 text-sm font-medium" style={{ color: site.branding.primary }}>Learn more →</button></div>)}</div></section><ContactBlock site={site} /></main><Footer site={site} /></>; }

function BinanceLayout({ site }: { site: SupportSite }) { const [query, setQuery] = React.useState(""); return <div className="bg-[#0b0e11] text-[#eaecef]"><Header site={site} dark binance /><section className="px-4 py-14 text-center sm:px-6 sm:py-20"><h1 className="text-3xl font-semibold sm:text-4xl md:text-5xl">{site.heroTitle}</h1><p className="mx-auto mt-4 max-w-xl text-[#848e9c]">{site.heroSubtitle}</p><SearchBox site={site} query={query} setQuery={setQuery} dark /></section><main className="mx-auto max-w-6xl space-y-16 px-6 py-12 lg:px-10"><section><h2 className="text-2xl font-semibold">Popular Topics</h2><div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{site.categories.map((category) => <div key={category} className="rounded-xl border border-white/10 bg-[#181a20] p-5 font-medium transition-colors hover:border-[#f0b90b]/60"><span className="mr-3 text-[#f0b90b]">•</span>{category}</div>)}</div></section><section><h2 className="text-2xl font-semibold">Frequently Asked Questions</h2><div className="mt-6 space-y-3">{site.faqs.map((faq) => <div key={faq.id} className="rounded-xl border border-white/10 bg-[#181a20] p-5"><h3 className="font-medium">{faq.question}</h3><p className="mt-2 text-sm leading-6 text-[#848e9c]">{faq.answer}</p></div>)}</div></section><section><h2 className="text-2xl font-semibold">Browse Help Topics</h2><div className="mt-6 grid gap-4 md:grid-cols-2">{site.categories.map((category, i) => <div key={`${category}-browse`} className="rounded-xl bg-[#181a20] p-6"><h3 className="font-semibold text-[#f0b90b]">{category}</h3><ul className="mt-4 space-y-2 text-sm text-[#848e9c]">{site.articles.slice(i % 2, (i % 2) + 3).map((a) => <li key={a.id}>• {a.title}</li>)}</ul></div>)}</div></section><ContactBlock site={site} /></main><Footer site={site} /></div>; }

function BydLayout({ site }: { site: SupportSite }) { return <><Header site={site} corporate /><section className="relative isolate overflow-hidden px-4 py-20 text-white sm:px-6 sm:py-28 lg:px-16 lg:py-40"><img src="/support-templates/byd-showroom.webp" alt="BYD showroom" className="absolute inset-0 -z-20 size-full object-cover object-center" /><div className="absolute inset-0 -z-10 bg-black/55" /><div className="relative mx-auto max-w-6xl"><p className="text-sm font-semibold uppercase tracking-[0.25em] text-red-300">BYD Global</p><h1 className="mt-5 text-4xl font-semibold uppercase tracking-tight sm:text-5xl md:text-7xl">CONTACT US</h1><p className="mt-6 max-w-2xl text-lg font-medium uppercase tracking-[0.12em] text-white/85">CONNECT WITH US, YOUR SATISFACTION STARTS HERE</p></div></section><main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-10"><h2 className="text-3xl font-semibold">Global Headquarters</h2><p className="mt-3 text-muted-foreground">BYD Company Limited · Customer support and product enquiries</p><div className="mt-12 grid gap-8 md:grid-cols-2 lg:grid-cols-3">{site.categories.map((category, i) => <div key={category} className="border-t-2 border-red-600 pt-5"><MapPin className="size-5 text-red-600" /><h3 className="mt-4 text-xl font-semibold">{category}</h3><p className="mt-3 text-sm leading-6 text-muted-foreground">{i === 0 ? "Online support headquarters" : "Find customer service, technical help, and local assistance for your account."}</p><p className="mt-5 text-sm font-medium">Customer Service</p><p className="text-sm text-muted-foreground">Monday to Saturday · 9:00am–6:00pm</p></div>)}</div><div className="mt-14 clear-both lg:mt-20"><ContactBlock site={site} /></div></main><Footer site={site} /></>; }

function WellsFargoLayout({ site }: { site: SupportSite }) {
  const [query, setQuery] = React.useState("");
  const categoryVisuals = [
    [Wallet, "bg-[#fff4d6]", "text-[#a56b00]"],
    [Smartphone, "bg-[#e8f1ff]", "text-[#2563a8]"],
    [Sparkles, "bg-[#f4e9ff]", "text-[#7836a5]"],
    [CandlestickChart, "bg-[#e9f7ed]", "text-[#27734a]"],
    [CreditCard, "bg-[#fff0e8]", "text-[#b04a24]"],
    [House, "bg-[#e8f6f5]", "text-[#14766e]"],
    [Banknote, "bg-[#f1edff]", "text-[#5c43a5]"],
    [CircleAlert, "bg-[#fff0f1]", "text-[#b4233c]"],
  ] as const;
  const connectionCards = [
    [MapPin, "Find a Wells Fargo bank", "Search our nationwide ATMs and branches.", "See what’s near you →"],
    [Clock3, "Make an appointment", "Connect with a Wells Fargo banker to get personalized help.", "Schedule online →"],
    [Headphones, "Give us a call", "Find the right Wells Fargo phone number.", "Call us →"],
  ] as const;
  return <div className="bg-white text-[#2d2d2d]">
    <header className="border-t-4 border-[#5d1735] border-b-4 border-[#ffcd00] bg-[#d71920] text-white">
      <div className="mx-auto flex min-h-20 max-w-[1500px] items-center justify-between gap-5 px-5 py-3 sm:px-8 lg:px-10"><a href="#home" aria-label="Wells Fargo home" className="flex min-w-0 shrink-0 items-center px-1 py-1"><img src="/support-templates/logos/wells-fargo.svg" alt="Wells Fargo" className="h-7 w-auto max-w-[11rem] object-contain object-left sm:h-10 sm:max-w-[16rem]" /></a><nav className="flex items-center gap-4 text-sm sm:gap-7 sm:text-base"><a href="#locations" className="hidden hover:underline sm:inline">ATMs/Locations</a><a href="#help" className="hover:underline">Help</a><a href="#espanol" className="hidden hover:underline sm:inline">Español</a><a href="#search" aria-label="Search" className="inline-flex size-9 items-center justify-center text-2xl leading-none hover:bg-white/10"><Search className="size-6" /></a><a href="#sign-on" className="rounded-full bg-white px-3 py-2 text-xs font-medium text-[#333] shadow-sm hover:bg-[#f4f4f4] sm:px-5 sm:py-2.5 sm:text-base">Sign On</a></nav></div>
    </header>
    <main>
      <section className="border-b border-[#dedede] bg-[#f5f5f5] px-5 py-12 sm:px-8 sm:py-16 lg:py-20"><div className="mx-auto max-w-7xl"><p className="text-sm font-semibold uppercase tracking-[0.16em] text-[#8c1d40]">Customer support</p><h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-[#333] sm:text-5xl">{site.heroTitle}</h1><p className="mt-4 text-xl text-[#555]">{site.heroSubtitle}</p><div className="mt-7 max-w-2xl"><SearchBox site={site} query={query} setQuery={setQuery} /></div></div></section>
      <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-16"><h2 className="text-2xl font-semibold text-[#333] sm:text-3xl">Connect to information and support</h2><div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{site.categories.map((category, index) => { const [Icon, tileColor, iconColor] = categoryVisuals[index % categoryVisuals.length]; return <a key={category} href="#category" className="group flex min-h-40 flex-col border border-[#d8d8d8] bg-white p-5 transition hover:border-[#8c1d40] hover:shadow-md"><span className={`flex size-14 items-center justify-center rounded-2xl ${tileColor}`}><Icon className={`size-7 ${iconColor}`} strokeWidth={1.8} /></span><h3 className="mt-5 text-lg font-semibold text-[#333]">{category}</h3><span className="mt-auto pt-5 text-sm font-semibold text-[#8c1d40] group-hover:underline">Get info <ArrowRight className="ml-1 inline size-4" /></span></a>; })}</div></section>
      <section className="bg-[#f4f4f4] px-5 py-12 sm:px-8 lg:py-16"><div className="mx-auto grid max-w-7xl gap-8 lg:grid-cols-[1.15fr_.85fr] lg:items-center"><div><p className="text-sm font-semibold uppercase tracking-[0.16em] text-[#8c1d40]">Your virtual assistant</p><h2 className="mt-3 text-3xl font-semibold text-[#333]">Just ask Fargo<sup className="text-sm">®</sup></h2><p className="mt-4 max-w-xl text-base leading-7 text-[#555]">Your virtual assistant in the mobile app is always ready to help. Get answers, insights, and shortcuts with Fargo.</p><ul className="mt-6 space-y-2 text-sm text-[#444]">{["Show me my Amazon purchases.", "What’s my routing number?", "Do I have any pending transactions?"].map((prompt) => <li key={prompt} className="border-l-2 border-[#ffcd00] pl-3">{prompt}</li>)}</ul><a href="#fargo" className="mt-7 inline-flex items-center bg-[#8c1d40] px-5 py-3 text-sm font-semibold text-white hover:bg-[#701632]">Meet Fargo <ArrowRight className="ml-2 size-4" /></a></div><div className="overflow-hidden border-t-8 border-[#ffcd00] bg-white shadow-sm"><img src="/support-templates/wells-fargo-fargo.png" alt="Two people using Fargo with a lightbulb illustration" className="h-44 w-full object-cover object-center sm:h-52" /><div className="p-6"><MessageCircle className="size-8 text-[#8c1d40]" /><p className="mt-4 text-xl font-medium text-[#333]">Help when you need it, right from your phone.</p><p className="mt-3 text-sm leading-6 text-[#666]">Use the Wells Fargo Mobile app to ask questions and get simple next steps.</p></div></div></div></section>
      <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-16"><h2 className="text-2xl font-semibold text-[#333] sm:text-3xl">Other ways to connect with us</h2><div className="mt-8 grid gap-5 md:grid-cols-3">{connectionCards.map(([Icon, title, description, action]) => <a key={title} href="#contact" className="group border-t-4 border-[#c41230] bg-[#fafafa] p-6 transition hover:bg-[#f4f4f4]"><Icon className="size-7 text-[#8c1d40]" /><h3 className="mt-5 text-lg font-semibold text-[#333]">{title}</h3><p className="mt-3 min-h-12 text-sm leading-6 text-[#666]">{description}</p><span className="mt-5 inline-block text-sm font-semibold text-[#8c1d40] group-hover:underline">{action}</span></a>)}</div></section>
      <section className="border-t border-[#dedede] px-5 py-9 text-xs leading-5 text-[#666] sm:px-8"><div className="mx-auto max-w-7xl"><p>Investment and Insurance Products are:</p><ul className="mt-2 list-disc space-y-1 pl-5"><li>Not Insured by the FDIC or Any Federal Government Agency</li><li>Not a Deposit or Other Obligation of, or Guaranteed by, the Bank or Any Bank Affiliate</li><li>Subject to Investment Risks, Including Possible Loss of the Principal Amount Invested</li></ul><p className="mt-5 max-w-5xl">Deposit products offered by Wells Fargo Bank, N.A. Member FDIC. Availability may be affected by your mobile carrier’s coverage area. Your mobile carrier’s message and data rates may apply.</p></div></section>
    </main>
    <footer className="bg-[#8c1d40] px-5 py-9 text-sm text-white sm:px-8"><div className="mx-auto flex max-w-7xl flex-col gap-5 sm:flex-row sm:items-center sm:justify-between"><img src="/support-templates/logos/wells-fargo.svg" alt="Wells Fargo" className="h-7 w-auto max-w-[12rem] object-contain object-left" /><div className="flex flex-wrap gap-x-6 gap-y-2 text-white/80"><a href="#privacy" className="hover:text-white">Privacy, Cookies, Security &amp; Legal</a><a href="#feedback" className="hover:text-white">How was your experience?</a><span>© 1999–2026 Wells Fargo</span></div></div></footer>
  </div>;
}

function BitcoinLayout({ site }: { site: SupportSite }) {
  const categoryDetails = [
    ["📖", "Are you new to Bitcoin and cryptocurrencies? Read on for some simple guides and...", "1 author · 31 articles"],
    ["🧑‍💼", "How to buy Bitcoin and other cryptocurrency via the Bitcoin.com Wallet app or the...", "1 author · 6 articles"],
    ["🔐", "Learn how to use the Bitcoin.com Wallet app", "5 authors · 125 articles"],
    ["🌐", "Learn how to navigate in web3, the next evolution of the internet", "1 author · 5 articles"],
    ["🛑", "Learn about the most common crypto-related scams, and how to avoid them", "1 author · 1 article"],
    ["🪙", "How to sell Bitcoin and other cryptocurrency via the Bitcoin.com Wallet app or the...", "1 author · 1 article"],
    ["🧩", "How to use Bitcoin.com's blockchain explorer", "1 author · 1 article"],
    ["🤖", "Questions and answers related to our other products", "1 author · 6 articles"],
    ["🟣", "Learn about Bitcoin.com's rewards and utility token", "2 authors · 30 articles"],
  ];
  return <><Header site={site} /><section className="mx-auto max-w-5xl px-4 py-12 text-center sm:px-6 sm:py-16"><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl md:text-5xl">{site.heroTitle}</h1><p className="mx-auto mt-4 max-w-xl text-lg opacity-65">{site.heroSubtitle}</p><div className="mx-auto mt-10 max-w-2xl"><SearchBox site={site} query={""} setQuery={() => undefined} /></div></section><main className="mx-auto max-w-5xl px-4 pb-14 sm:px-6 sm:pb-20"><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{site.categories.map((category, i) => { const [icon, description, metadata] = categoryDetails[i] ?? ["📚", `Learn how to use Bitcoin.com ${category.toLowerCase()}.`, "1 author · 1 article"]; return <article key={category} className="min-h-[220px] rounded-2xl border border-[#e4e7ec] bg-white p-4 sm:min-h-[250px] sm:p-6 shadow-sm transition-shadow hover:shadow-lg"><div className="flex size-8 items-center justify-center text-[25px] leading-none" role="img" aria-label={`${category} icon`}>{icon}</div><h2 className="mt-5 text-lg font-semibold">{category}</h2><p className="mt-2 text-sm leading-5 text-[#667085]">{description}</p><p className="mt-6 text-xs text-[#667085]"><span className="mr-1 inline-flex size-5 items-center justify-center rounded-full bg-[#f7931a] text-[13px] text-white">₿</span>{metadata}</p></article>; })}</div><div className="mx-auto mt-14 max-w-2xl rounded-2xl bg-[#f2f5fa] p-8 text-center"><MessageCircle className="mx-auto size-8" style={{ color: site.branding.primary }} /><h2 className="mt-4 text-2xl font-semibold">Need more help?</h2><p className="mt-2 text-sm text-muted-foreground">Chat with our support team and get help with your Bitcoin.com account.</p>{site.contact.enabled.liveChat && <a href={site.contact.liveChatUrl || "#live-chat"} className="mt-5 inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold text-white" style={{ background: site.branding.primary }}><MessageCircle className="size-4" /> Start live chat</a>}</div><div className="mt-16 flex items-center justify-between border-t pt-8"><span className="font-semibold">{site.branding.businessName}</span><span className="text-sm text-muted-foreground">Download the app · English</span></div></main></>; }

const bitsoCategoryIcons: Record<string, string> = {
  "Your Bitso Account": "/support-templates/bitso-icons/account.png",
  "Account Security": "/support-templates/bitso-icons/security.png",
  "Deposits and Withdrawals": "/support-templates/bitso-icons/deposits.png",
  "Buy and Sell Crypto": "/support-templates/bitso-icons/buy-sell.png",
  Stocks: "/support-templates/bitso-icons/stocks.png",
  Earnings: "/support-templates/bitso-icons/earnings.png",
  "Advanced Trading": "/support-templates/bitso-icons/trading.png",
  "Taxes and Reports": "/support-templates/bitso-icons/taxes.png",
  "Crypto and Market": "/support-templates/bitso-icons/crypto-market.png",
  "Trust and Transparency": "/support-templates/bitso-icons/trust.png",
  "News and Announcements": "/support-templates/bitso-icons/news.png",
};

function BitsoLayout({ site }: { site: SupportSite }) {
  const [query, setQuery] = React.useState("");
  const logoSrc = site.branding.logoUrl || "/support-templates/logos/bitso-custom.png";
  return <div className="bg-white text-[#2a2033]">
    <div className="border-b border-[#ece9f2] bg-[#fbfafc] px-4 py-2 text-center text-xs text-[#746b7d]"><a href="http://status.bitso.com/" className="hover:text-[#5b35d5]">Service under maintenance</a></div>
    <header className="border-b border-[#ece9f2] bg-white px-4 py-4 sm:px-6 lg:px-10">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-5">
        <a href="#home" className="shrink-0" aria-label={`${site.branding.businessName} home`}><img src={logoSrc} alt={site.branding.businessName} className="h-8 w-auto max-w-36 object-contain object-left" /></a>
        <div className="flex items-center gap-4 text-xs text-[#746b7d] sm:gap-7">
          <a href="#home" className="hidden hover:text-[#5b35d5] sm:inline">Take me back to the home page</a>
          <button type="button" className="inline-flex items-center gap-1.5 rounded-md border border-[#e3deea] px-2.5 py-1.5 font-medium text-[#4d4357]">en-us <ChevronDown className="size-3" /></button>
        </div>
      </div>
    </header>
    <main>
      <section className="bg-[#f8f6ff] px-4 py-12 text-center sm:px-6 sm:py-20 lg:py-24">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7d718b]">{site.branding.businessName}</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.04em] text-[#241b35] sm:text-5xl">{site.heroTitle}</h1>
        <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-[#6f6679]">{site.heroSubtitle}</p>
        <div className="mx-auto mt-8 max-w-2xl"><SearchBox site={site} query={query} setQuery={setQuery} /></div>
      </section>
      <section className="mx-auto max-w-6xl px-5 py-12 sm:px-6 lg:px-10 lg:py-16">
        <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-8 sm:gap-y-10 lg:gap-x-14 lg:gap-y-12">
          {site.categories.map((category) => <a key={category} href="#category" className="group flex min-h-36 flex-col items-center justify-center rounded-xl px-2 py-3 text-center transition hover:bg-[#f7f6fb]"><img src={bitsoCategoryIcons[category] || "/support-templates/bitso-icons/account.png"} alt="" className="h-24 w-24 object-contain" /><span className="mt-2 text-[13px] font-medium leading-5 text-[#241b35] underline-offset-2 group-hover:underline">{category}</span></a>)}
        </div>
        <div className="mx-auto mt-14 max-w-3xl rounded-2xl border border-[#ebe7f1] bg-[#f8f6ff] px-6 py-9 text-center sm:px-10">
          <MessageCircle className="mx-auto size-8 text-[#5b35d5]" />
          <h2 className="mt-4 text-2xl font-semibold text-[#30253d]">Didn&apos;t find what you were looking for?</h2>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-[#746b7d]">For a faster and more efficient service, we recommend that you open a chat, where an expert will assist you as soon as possible.</p>
          {site.contact.enabled.liveChat && <a href={site.contact.liveChatUrl || "#live-chat"} className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#5b35d5] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#4d2bc2]"><MessageCircle className="size-4" /> Open a chat</a>}
        </div>
      </section>
    </main>
    <footer className="border-t border-[#ece9f2] bg-white px-5 py-10 text-sm text-[#746b7d] sm:px-6 lg:px-10">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 sm:flex-row sm:items-end sm:justify-between"><div><img src={logoSrc} alt="" className="h-7 w-auto max-w-32 object-contain object-left" /><p className="mt-4 text-xs">2014 - {new Date().getFullYear()} ©Bitso - all rights reserved Bitso®</p></div><div className="flex gap-5 text-xs"><a href="https://www.facebook.com/bitsoex" className="hover:text-[#5b35d5]">Facebook</a><a href="https://twitter.com/bitsoex" className="hover:text-[#5b35d5]">Twitter</a><a href="https://www.youtube.com/channel/UCZABh3s-GwEYRZeba2wHZPQ" className="hover:text-[#5b35d5]">YouTube</a></div></div>
    </footer>
  </div>;
}

function ChangellyLayout({ site }: { site: SupportSite }) {
  const [query, setQuery] = React.useState("");
  const articleGroups = site.categories.map((category, index) => ({
    category,
    articles: site.articles.slice(index % 3, (index % 3) + 3),
  }));
  const footerColumns = [
    ["Home", "Cookie policy"],
    ["About Us", "Privacy Policy", "Terms of Use", "Blog"],
    ["Main page", "Supported currencies", "Affiliate program"],
  ];
  return <div className="bg-white text-[#202124]">
    <header className="border-b border-[#eeeeee] bg-white px-4 py-3 sm:px-6 lg:px-10">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-6">
        <img src="/support-templates/logos/changelly.png" alt="Changelly" className="h-12 w-auto max-w-48 object-contain object-left sm:h-20 sm:max-w-72" />
        <nav className="hidden items-center gap-2 text-[11px] font-semibold uppercase tracking-wide sm:flex">
          <a href="#login" className="bg-[#00df76] px-4 py-2.5 text-[#111111]">Login</a>
          <a href="#signup" className="bg-[#00df76] px-4 py-2.5 text-[#111111]">Sign up</a>
          <a href="#ticket" className="bg-[#00df76] px-4 py-2.5 text-[#111111]">Submit a ticket</a>
          <span className="ml-1 text-xs font-normal normal-case text-[#555555]">English⌄</span>
        </nav>
      </div>
    </header>
    <main>
      <section className="bg-[#f7f7f7] px-4 py-12 text-center sm:px-6 sm:py-14 lg:py-20">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#777777]">Changelly Support</p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-[#202124] sm:text-4xl md:text-5xl">{site.heroTitle}</h1>
        <p className="mx-auto mt-4 max-w-2xl text-base text-[#666666]">{site.heroSubtitle}</p>
        <div className="mx-auto mt-8 max-w-2xl"><SearchBox site={site} query={query} setQuery={setQuery} /></div>
      </section>
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12 lg:px-10 lg:py-16">
        <div className="grid gap-x-10 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
          {articleGroups.map(({ category, articles }) => <section key={category} className="border-t border-[#eeeeee] pt-5">
            <h2 className="text-lg font-semibold text-[#202124]">{category}</h2>
            <div className="mt-4 space-y-3">{articles.map((article) => <a key={article.id} href="#article" className="block text-sm leading-5 text-[#5d5d5d] hover:text-[#00b961]">{article.title}</a>)}</div>
            <a href="#articles" className="mt-5 inline-block text-xs font-bold uppercase tracking-wide text-[#00b961]">See all articles →</a>
          </section>)}
        </div>
        <section className="mx-auto mt-16 max-w-3xl border-t border-[#eeeeee] pt-10 text-center">
          <h2 className="text-2xl font-semibold text-[#202124]">Can&apos;t find what you&apos;re looking for?</h2>
          <p className="mt-3 text-sm text-[#666666]">Let us help you find the answer.</p>
          <a href="#ticket" className="mt-6 inline-flex bg-[#00df76] px-6 py-3 text-sm font-semibold text-[#111111]">Submit a ticket</a>
        </section>
      </section>
    </main>
    <footer className="bg-black px-4 py-10 text-sm text-white sm:px-6 sm:py-12 lg:px-10">
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-10 sm:grid-cols-3">{footerColumns.map((column, index) => <div key={index}><h3 className="mb-4 font-semibold">{index === 0 ? "Home" : index === 1 ? "Company" : "Main"}</h3><div className="space-y-3 text-white/65">{column.map((item) => <a key={item} href="#footer" className="block hover:text-white">{item}</a>)}</div></div>)}</div>
        <div className="mt-10 border-t border-white/15 pt-6 text-xs text-white/50">© {new Date().getFullYear()} Changelly. Support center.</div>
      </div>
    </footer>
  </div>;
}
function CashAppLayout({ site }: { site: SupportSite }) { const [query, setQuery] = React.useState(""); return <><Header site={site} /><section className="bg-[#00d64f] px-4 py-14 text-center text-black sm:px-6 sm:py-20"><p className="text-sm font-semibold">Personalized help is one step away</p><h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-5xl">{site.heroTitle}</h1><SearchBox site={site} query={query} setQuery={setQuery} /></section><main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-10"><section><h2 className="text-2xl font-semibold">Popular Topics</h2><div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{site.articles.slice(0, 6).map((article) => <div key={article.id} className="rounded-xl bg-[#f5f5f5] p-5 font-medium">{article.title}</div>)}</div></section><section className="mt-16"><h2 className="text-2xl font-semibold">Browse</h2><div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{site.categories.map((category) => <div key={category} className="flex items-center justify-between border-b py-4 font-medium"><span>{category}</span><ArrowRight className="size-4" /></div>)}</div></section><div className="mt-16 rounded-2xl bg-black p-8 text-white"><h2 className="text-2xl font-semibold">Contact us</h2><p className="mt-2 text-white/65">Start a chat in your Cash App account for fast support.</p><button className="mt-5 rounded-full bg-[#00d64f] px-5 py-3 text-sm font-semibold text-black">Start a chat</button></div></main><Footer site={site} /></>; }

function BlockchainLayout({ site }: { site: SupportSite }) {
  const [query, setQuery] = React.useState("");
  const articles = [...site.articles, ...site.articles.slice(0, 2)];
  const footerColumns = [
    ["Wallet", "Exchange", "Explorer", "Institutional", "Learn"],
    ["Prices", "Charts", "APIs", "Status", "Open Source", "Research"],
    ["Legal & Privacy", "Support", "Blog", "Security", "Podcast"],
    ["About", "Careers Hiring", "Press Center", "Prime", "Ventures", "NMLS Consumer Access"],
  ];
  return <div className="bg-white text-[#101828]">
    <header className="flex flex-wrap items-center justify-between gap-3 bg-[#121f35] px-4 py-3.5 text-sm text-white sm:px-6 lg:px-10">
      <div className="flex items-center gap-2"><img src="/support-templates/logos/blockchain.png" alt="" className="h-8 w-8 object-contain" /><span className="text-lg font-semibold tracking-tight">Blockchain<span className="font-normal text-white/70">.com</span></span></div>
      <div className="flex items-center gap-3"><a href="#signin" className="rounded border border-white/80 px-3 py-2 text-xs font-medium sm:px-5 sm:text-sm">Sign in</a><a href="#request" className="hidden rounded bg-white px-3 py-2 text-xs font-medium text-[#121f35] sm:inline sm:px-5 sm:text-sm">Submit a request</a></div>
    </header>
    <main>
      <section className="bg-gradient-to-r from-[#2864c7] via-[#4f46c5] to-[#7c3aed] px-4 py-12 text-center text-white sm:px-6 sm:py-14 lg:py-16"><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl md:text-5xl">How can we help?</h1><p className="mt-3 text-lg text-white/85">Blockchain.com Support Center</p></section>
      <section className="px-4 pb-8 pt-10 sm:px-6 sm:pt-12 lg:px-10"><div className="mx-auto max-w-3xl"><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search..." className="w-full rounded-none border border-[#d9e1ec] px-5 py-4 text-sm outline-none placeholder:text-[#98a2b3] focus:border-[#2f80ed]" />{query && <div className="border border-t-0 border-[#d9e1ec] p-3 text-sm text-[#667085]">Search results will appear here.</div>}</div></section>
      <section className="mx-auto grid max-w-6xl gap-4 px-6 lg:grid-cols-2 lg:px-10"><div className="border border-[#d8e5f8] bg-[#f2f7ff] p-6"><div className="flex items-center gap-3 text-[#2f80ed]"><Wallet className="size-6" /><h2 className="text-base font-semibold">Blockchain.com Wallet</h2></div><p className="mt-5 text-sm text-[#2f80ed]">The easiest way to buy, sell, and store crypto.</p></div><div className="border border-[#d8e5f8] bg-[#f2f7ff] p-6"><div className="flex items-center gap-3 text-[#2f80ed]"><CandlestickChart className="size-6" /><h2 className="text-base font-semibold">Exchange</h2></div><p className="mt-5 text-sm text-[#2f80ed]">The fastest, most secure way to trade crypto.</p></div></section>
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-11 lg:px-10"><h2 className="text-2xl font-bold">Featured articles</h2><div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">{articles.slice(0, 6).map((article) => <article key={`${article.id}-${article.title}`} className="flex min-h-52 flex-col rounded-lg border border-[#e4e7ec] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,.04)]"><span className="text-xs font-bold uppercase tracking-wide text-[#2864c7]">{article.category}</span><h3 className="mt-3 text-[15px] font-bold leading-6">{article.title}</h3><p className="mt-2 line-clamp-3 text-sm leading-5 text-[#667085]">{article.description}</p><a href="#article" className="mt-auto pt-5 text-sm font-medium text-[#2864c7]">Read article &gt;</a></article>)}</div></section>
      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16 lg:px-10"><h2 className="text-2xl font-bold">FAQ</h2><div className="mt-5 divide-y divide-[#eaecf0] border-t border-[#eaecf0]">{site.faqs.slice(0, 5).map((faq) => <div key={faq.id} className="py-4 text-sm font-medium">{faq.question}</div>)}</div></section>
    </main>
    <footer className="bg-[#121f35] px-6 py-12 text-sm text-white/75 lg:px-10"><div className="mx-auto max-w-6xl"><a href="#request" className="inline-block rounded bg-white px-5 py-2 font-medium text-[#121f35]">Submit a request</a><div className="mt-10 flex flex-wrap gap-3 text-white/55"><span>Twitter</span><span>Instagram</span><span>Medium</span></div><div className="mt-10 grid gap-8 border-t border-white/10 pt-8 sm:grid-cols-2 lg:grid-cols-4">{footerColumns.map((column, index) => <div key={index} className="space-y-3">{column.map((item) => <a key={item} href="#footer" className="block hover:text-white">{item}</a>)}</div>)}</div></div></footer>
  </div>;
}

function ZelleLayout({ site }: { site: SupportSite }) {
  return <div className="min-h-full bg-white text-[#202025]">
    <header className="bg-[#6d1ed4] text-white">
      <div className="mx-auto flex max-w-6xl items-center px-6 py-4 sm:px-8">
        <a href="#home" aria-label={`${site.branding.businessName} home`} className="flex items-center gap-2 text-3xl font-bold tracking-[-0.08em] sm:text-4xl">
          <span className="inline-flex size-8 items-center justify-center rounded-[0.65rem] border-2 border-white/90 text-xl font-black leading-none sm:size-9">Z</span>
          <span>Zelle<sup className="ml-0.5 text-[0.4em] align-super tracking-normal">®</sup></span>
        </a>
      </div>
    </header>
    <main>
      <section className="mx-auto max-w-5xl px-6 pb-12 pt-14 sm:px-8 sm:pb-16 sm:pt-20 lg:pt-24">
        <h1 className="text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">{site.heroTitle}</h1>
        <h2 className="mt-7 text-xl font-semibold leading-8 sm:text-2xl">{site.heroSubtitle}</h2>
        <p className="mt-6 max-w-4xl text-base leading-7 text-[#55555c]">When using or enrolling with Zelle<sup>®</sup> within your financial institution&apos;s mobile app or online banking service, your bank or credit union will assist you with any issues you may be experiencing. For further assistance, please reach out directly to your financial institution at the number on the back of your debit card.</p>
        <p className="mt-8 max-w-4xl text-base leading-7 text-[#55555c]">Let us know how we can help you with Zelle<sup>®</sup>.</p>
        <p className="mt-3 max-w-4xl text-base leading-7 text-[#55555c]">Below are support categories to help you find answers to your questions and contact Zelle<sup>®</sup> Support.</p>
      </section>
      <section id="report-a-scam" className="border-t border-[#ececf0] bg-[#f7f7f8]">
        <div className="mx-auto max-w-5xl px-6 py-12 sm:px-8 sm:py-16">
          <h2 className="text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">Report a Scam</h2>
          <p className="mt-5 max-w-4xl text-base leading-7 text-[#55555c]">A scam is when you are deceived into knowingly sending money to someone. For example, someone tricked or persuaded you into sending money, or promised that you would receive something in return that they did not provide.</p>
          <p className="mt-5 max-w-4xl text-base leading-7 text-[#55555c]">Zelle<sup>®</sup> does not offer purchase protection. If you&apos;ve been a victim of fraud or a scam, contact your financial institution to report the incident and confirm if any reimbursement options are available.</p>
          <p className="mt-5 max-w-4xl text-base leading-7 text-[#55555c]">Additionally, if you suspect someone attempted to scam you, you can also use this form to report the incident, regardless of how you are enrolled with Zelle<sup>®</sup>.</p>
          <a href={site.contact.liveChatUrl || "#contact"} className="mt-8 inline-flex items-center bg-[#6d1ed4] px-7 py-3 text-sm font-bold uppercase tracking-[0.08em] text-white transition hover:bg-[#5715ad]">Report a scam</a>
        </div>
      </section>
    </main>
    <footer className="border-t border-[#ececf0] bg-white px-6 py-8 text-xs leading-5 text-[#66666d] sm:px-8">
      <div className="mx-auto max-w-5xl">© {new Date().getFullYear()} Early Warning Services, LLC. All rights reserved. Zelle, the Zelle related marks, and the color purple are registered trademarks and/or trademarks of Early Warning Services, LLC. Other product and company names mentioned herein are the property of their respective owners.</div>
    </footer>
  </div>;
}

function LunoLayout({ site }: { site: SupportSite }) {
  const [query, setQuery] = React.useState("");
  const troubleshooting = site.articles.slice(0, 4);
  const howToUse = site.articles.slice(4, 8);
  const featured = [
    ["Profile", "Accidentally created a new account when you already have one?", "A person may only have one Luno account. We&apos;ll help you get access to your original account."],
    ["Security", "Lost or stolen phone?", "If your mobile phone has been lost or stolen, and you can&apos;t sign in to your Luno app, here&apos;s what you need to do."],
  ];
  const articleCards = (items: typeof troubleshooting) => <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{items.map((article) => <article key={article.id} className="flex min-h-32 flex-col rounded-xl border border-[#e1e3eb] bg-white p-4 shadow-sm"><h3 className="text-sm font-semibold leading-5 text-[#091699]">{article.title}</h3><a href="#support" className="mt-auto inline-flex items-center pt-5 text-xs font-medium text-[#091699] hover:underline">Read article <ArrowRight className="ml-1 size-3" /></a></article>)}</div>;
  return <div className="min-h-full bg-[#f8f9fd] text-[#172033]">
    <header className="fixed inset-x-0 top-0 z-30 bg-[#091699]/95 text-white shadow-sm backdrop-blur">
      <div className="flex items-center justify-between px-4 py-3 md:px-6">
        <a href="#home" aria-label="Luno Help Centre home" className="flex items-center gap-2"><span className="text-2xl font-bold tracking-[-0.08em]">Luno</span><span className="hidden text-xs sm:inline">Help Centre</span></a>
        <div className="flex items-center gap-3 md:gap-6"><a href="#status" className="hidden text-sm font-semibold sm:inline">System status</a><a href="#sign-in" className="rounded-full border-2 border-white px-4 py-1.5 text-sm font-semibold transition hover:bg-white hover:text-[#091699]">Sign In</a></div>
      </div>
    </header>
    <main className="mx-auto max-w-7xl px-3 pb-12 pt-24 sm:px-4 md:pb-16 md:pt-28">
      <section className="mb-8 text-center md:mb-10">
        <h1 className="text-2xl font-bold leading-tight text-[#091699] sm:text-3xl md:text-[2.85rem]">{site.heroTitle}</h1>
        <div className="relative mx-auto mt-6 max-w-2xl"><Search className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-[#091699]" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ask us anything" className="w-full rounded-full border-2 border-[#091699] bg-white px-12 py-3.5 text-base text-gray-700 shadow-sm outline-none md:px-14 md:py-4" /></div>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-[#091699] md:gap-3"><span className="font-bold">Common searches</span>{["update account information", "missing deposit", "forgot email"].map((item) => <button key={item} type="button" onClick={() => setQuery(item)} className="rounded-full border border-[#091699]/30 bg-white px-3 py-1 font-semibold hover:bg-[#eef1ff]">{item}</button>)}</div>
      </section>
      <section className="mb-10 grid gap-4 md:grid-cols-2">
        {featured.map(([label, title, description]) => <article key={label} className="rounded-2xl bg-[#091699] p-5 text-white md:p-6"><span className="inline-block rounded-full border-2 border-white/50 px-3 py-1 text-xs">{label}</span><h2 className="mt-4 text-lg font-bold md:text-xl">{title}</h2><p className="mt-2 text-sm leading-6 text-white/90">{description}</p><a href="#support" className="mt-5 inline-flex items-center text-sm font-medium hover:underline">Find out more <ArrowRight className="ml-2 size-4" /></a></article>)}
      </section>
      <section className="mb-10"><h2 className="mb-4 text-xl font-bold text-[#091699]">Troubleshooting</h2>{articleCards(troubleshooting)}<div className="mt-4 flex gap-2"><button type="button" aria-label="Previous troubleshooting articles" className="grid size-8 place-items-center rounded-full border border-gray-300 text-gray-400">‹</button><button type="button" aria-label="Next troubleshooting articles" className="grid size-8 place-items-center rounded-full border border-gray-300 text-gray-600">›</button></div></section>
      <section className="mb-10"><h2 className="mb-4 text-xl font-bold text-[#091699]">How to use Luno</h2>{articleCards(howToUse)}<div className="mt-4 flex gap-2"><button type="button" aria-label="Previous Luno articles" className="grid size-8 place-items-center rounded-full border border-gray-300 text-gray-400">‹</button><button type="button" aria-label="Next Luno articles" className="grid size-8 place-items-center rounded-full border border-gray-300 text-gray-600">›</button></div></section>
      <section className="grid gap-4 md:grid-cols-3"><article className="rounded-2xl bg-[#091699] p-6 text-white md:col-span-2"><h2 className="text-2xl font-bold">Ask Toshi for help</h2><p className="mt-2 max-w-xl text-sm leading-6 text-white/85">If you have any questions about using Luno, our digital assistant, Toshi, is here to help 24/7.</p><a href={site.contact.liveChatUrl || "#chat"} className="mt-5 inline-flex items-center rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-[#091699]">Toshi Chat <ArrowRight className="ml-2 size-4" /></a></article><div className="grid gap-4 sm:grid-cols-2 md:grid-cols-1"><a href="#security" className="rounded-2xl border border-[#dfe3ee] bg-white p-5 transition hover:border-[#091699]"><span className="text-xs font-semibold uppercase tracking-wide text-[#091699]">Security</span><h3 className="mt-2 font-semibold">Have a security concern?</h3><span className="mt-3 inline-flex items-center text-sm font-medium text-[#091699]">Report suspicious activity <ArrowRight className="ml-1 size-4" /></span></a><a href="#contact" className="rounded-2xl border border-[#dfe3ee] bg-white p-5 transition hover:border-[#091699]"><span className="text-xs font-semibold uppercase tracking-wide text-[#091699]">Support</span><h3 className="mt-2 font-semibold">Need more help?</h3><span className="mt-3 inline-flex items-center text-sm font-medium text-[#091699]">Send us a message <ArrowRight className="ml-1 size-4" /></span></a></div></section>
    </main>
  </div>;
}

function MetamaskLayout({ site }: { site: SupportSite }) {
  const [query, setQuery] = React.useState("");
  const popular = site.articles.slice(0, 4);
  const startGuides = site.articles.slice(4, 7);
  return <div className="min-h-full bg-[#fbfbf8] text-[#24272a]">
    <header className="bg-[#24272a] px-5 py-4 text-white sm:px-8 lg:px-12"><div className="mx-auto flex max-w-7xl items-center justify-between gap-5"><a href="#home" aria-label="MetaMask home" className="flex items-center gap-2 font-semibold tracking-tight"><span className="grid size-8 place-items-center rounded-full bg-[#f6851b] text-lg font-black text-white">M</span><span className="text-lg">MetaMask</span></a><nav className="flex items-center gap-4 text-sm"><a href="#community" className="hidden text-white/75 hover:text-white sm:inline">Follow</a><a href="#install" className="rounded-full bg-[#d7f764] px-4 py-2 font-semibold text-[#24272a] hover:bg-[#e3ff85]">Install MetaMask</a></nav></div></header>
    <main>
      <section className="bg-[#24272a] px-5 pb-14 pt-10 text-center text-white sm:px-8 sm:pb-20 sm:pt-16 lg:pb-24"><p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#d7f764]">MetaMask Help Center</p><h1 className="mt-4 text-4xl font-semibold tracking-[-0.04em] sm:text-6xl">{site.heroTitle}</h1><p className="mx-auto mt-5 max-w-xl text-base leading-7 text-white/70">{site.heroSubtitle}</p><div className="mx-auto mt-8 max-w-2xl"><SearchBox site={site} query={query} setQuery={setQuery} dark /></div></section>
      <section className="mx-auto max-w-6xl px-5 py-12 sm:px-8 lg:py-16"><div className="flex items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#68705e]">Popular questions</p><h2 className="mt-2 text-2xl font-semibold sm:text-3xl">Start here</h2></div><a href="#articles" className="hidden text-sm font-semibold underline-offset-4 hover:underline sm:inline">See all articles</a></div><div className="mt-7 grid gap-3 sm:grid-cols-2">{popular.map((article) => <a key={article.id} href="#article" className="group flex items-center justify-between gap-5 rounded-xl border border-[#dfe2d8] bg-white p-5 transition hover:border-[#24272a] hover:shadow-sm"><span className="font-medium">{article.title}</span><ArrowRight className="size-4 shrink-0 text-[#68705e] transition group-hover:translate-x-1" /></a>)}</div></section>
      <section className="bg-[#f0f1eb] px-5 py-12 sm:px-8 lg:py-16"><div className="mx-auto max-w-6xl"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#68705e]">Get started with Web3</p><h2 className="mt-2 text-2xl font-semibold sm:text-3xl">Your wallet, your gateway</h2><div className="mt-7 grid gap-4 md:grid-cols-3">{startGuides.map((article, index) => <a key={article.id} href="#article" className="group rounded-2xl bg-white p-6 shadow-sm transition hover:-translate-y-1"><span className="grid size-10 place-items-center rounded-full bg-[#d7f764] text-sm font-bold">0{index + 1}</span><h3 className="mt-6 text-lg font-semibold">{article.title}</h3><p className="mt-3 text-sm leading-6 text-[#676b66]">Learn the essential steps for using MetaMask confidently.</p><span className="mt-6 inline-flex items-center text-sm font-semibold">Learn more <ArrowRight className="ml-2 size-4 transition group-hover:translate-x-1" /></span></a>)}</div></div></section>
      <section className="mx-auto grid max-w-6xl gap-5 px-5 py-12 sm:px-8 md:grid-cols-2 lg:py-16"><a href="#community" className="rounded-2xl bg-[#24272a] p-7 text-white"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#d7f764]">Community</p><h2 className="mt-3 text-2xl font-semibold">Join discussions with other users.</h2><p className="mt-3 text-sm leading-6 text-white/70">Connect with the MetaMask community and find answers from fellow Web3 users.</p><span className="mt-6 inline-flex items-center text-sm font-semibold">MetaMask Community <ArrowRight className="ml-2 size-4" /></span></a><a href="#contact" className="rounded-2xl border border-[#dfe2d8] bg-white p-7"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#68705e]">Contact support</p><h2 className="mt-3 text-2xl font-semibold">Need more help?</h2><p className="mt-3 text-sm leading-6 text-[#676b66]">Get in touch if you are unable to find an answer elsewhere.</p><span className="mt-6 inline-flex items-center text-sm font-semibold">Contact support <ArrowRight className="ml-2 size-4" /></span></a></section>
    </main>
    <footer className="border-t border-[#dfe2d8] px-5 py-8 text-sm text-[#676b66] sm:px-8"><div className="mx-auto flex max-w-6xl flex-col justify-between gap-3 sm:flex-row"><span className="font-semibold text-[#24272a]">The MetaMask Help Center</span><span>Start · Configure · Manage crypto · Stay safe · More web3 · Develop</span></div></footer>
  </div>;
}

function PaypalLayout({ site }: { site: SupportSite }) {
  const [query, setQuery] = React.useState("");
  const groups = [
    ["Password and account access", "Resets, unlock account, unknown charges", site.articles.slice(0, 4), ShieldCheck],
    ["Payments", "Holds, declines, refunds, balance", site.articles.slice(4, 8), CreditCard],
    ["Account profile and set up", "Credit or debit card, bank account, email, phone", site.articles.slice(8, 12), Wallet],
    ["Disputes and account limitations", "Payment dispute, chargeback, limitation", site.articles.slice(12, 16), CircleAlert],
  ] as const;
  return <div className="min-h-full bg-white text-[#1d2733]">
    <header className="border-b border-[#dfe5eb] bg-white px-5 py-4 sm:px-8"><div className="mx-auto flex max-w-6xl items-center justify-between"><a href="#home" className="flex items-center gap-2 text-2xl font-bold tracking-[-0.06em] text-[#003087]" aria-label="PayPal Help Center home"><span className="grid size-9 place-items-center rounded-full bg-[#0070ba] text-sm font-black text-white">P</span>PayPal</a><nav className="hidden items-center gap-6 text-sm font-medium text-[#334155] sm:flex"><a href="#help">Help Center</a><a href="#contact">Contact Us</a><a href="#sign-in" className="rounded-full border border-[#0070ba] px-4 py-2 text-[#0070ba]">Log In</a></nav><span className="text-sm font-semibold text-[#0070ba] sm:hidden">Help</span></div></header>
    <main>
      <section className="bg-[#f5f7fa] px-5 py-12 text-center sm:px-8 sm:py-20"><p className="text-sm font-semibold text-[#0070ba]">Help Center - Contact Customer Support</p><h1 className="mt-4 text-4xl font-semibold tracking-[-0.04em] text-[#1d2733] sm:text-5xl">{site.heroTitle}</h1><div className="mx-auto mt-7 max-w-2xl"><SearchBox site={site} query={query} setQuery={setQuery} /></div></section>
      <section className="mx-auto max-w-6xl px-5 py-12 sm:px-8 lg:py-16"><h2 className="text-2xl font-semibold text-[#1d2733] sm:text-3xl">Common Issues</h2><div className="mt-7 grid gap-4 md:grid-cols-2">{groups.map(([title, subtitle, articles, Icon]) => <article key={title} className="rounded-xl border border-[#dfe5eb] bg-white p-6 shadow-[0_2px_8px_rgba(0,48,135,.05)]"><div className="flex items-start gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#e8f4fb] text-[#0070ba]"><Icon className="size-5" /></span><div><h3 className="text-lg font-semibold">{title}</h3><p className="mt-1 text-sm text-[#687585]">{subtitle}</p></div></div><ul className="mt-5 space-y-3 border-t border-[#edf0f3] pt-4">{articles.map((article) => <li key={article.id}><a href="#article" className="text-sm font-medium text-[#0070ba] hover:underline">{article.title}</a></li>)}</ul></article>)}</div></section>
      <section className="border-y border-[#dfe5eb] bg-[#fbfcfd] px-5 py-10 sm:px-8"><div className="mx-auto max-w-6xl"><h2 className="text-xl font-semibold">Recommended</h2><div className="mt-5 grid gap-3 sm:grid-cols-3">{["Resolution Center", "Contact Us", "Security Center"].map((item) => <a key={item} href="#recommended" className="rounded-lg border border-[#dfe5eb] bg-white p-5 text-sm font-semibold text-[#0070ba] hover:shadow-sm">{item}<ArrowRight className="ml-2 inline size-4" /></a>)}</div></div></section>
      <section className="mx-auto max-w-6xl px-5 py-12 sm:px-8 lg:py-16"><h2 className="text-2xl font-semibold">Browse by Topic</h2><div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{site.categories.map((category) => <a key={category} href="#topic" className="rounded-lg border border-[#dfe5eb] p-5 font-medium text-[#334155] transition hover:border-[#0070ba] hover:text-[#0070ba]">{category}<ArrowRight className="ml-2 inline size-4" /></a>)}</div></section>
    </main>
    <footer className="bg-[#003087] px-5 py-8 text-sm text-white sm:px-8"><div className="mx-auto flex max-w-6xl flex-col justify-between gap-3 sm:flex-row"><span className="font-bold">PayPal Help Center</span><span className="text-white/70">Privacy · Legal · Security · © {new Date().getFullYear()} PayPal</span></div></footer>
  </div>;
}

function TwtSupportLayout({ site }: { site: SupportSite }) {
  const [query, setQuery] = React.useState("");
  const premium = site.articles.slice(0, 2);
  return <div className="min-h-full bg-[#0d1024] text-[#f8f9ff]">
    <header className="border-b border-white/10 bg-[#0d1024] px-5 py-4 sm:px-8"><div className="mx-auto flex max-w-7xl items-center justify-between"><a href="#home" className="flex items-center gap-3 text-xl font-bold"><span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-[#19d3ae] to-[#6d4aff] text-sm">TWT</span><span>TWT Support</span></a><nav className="hidden items-center gap-6 text-sm text-white/70 sm:flex"><a href="#trending">Trending Topics</a><a href="#status">System Status</a><a href="#connect" className="rounded-full bg-[#6d4aff] px-4 py-2 font-semibold text-white">Get Support</a></nav></div></header>
    <main>
      <section className="relative overflow-hidden px-5 pb-16 pt-14 text-center sm:px-8 sm:pb-24 sm:pt-20"><div className="absolute left-1/2 top-0 -z-0 size-96 -translate-x-1/2 rounded-full bg-[#6d4aff]/25 blur-3xl" /><div className="relative"><p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#19d3ae]">24/7 Support Available</p><h1 className="mx-auto mt-5 max-w-3xl whitespace-pre-line text-5xl font-bold leading-[1.05] tracking-[-0.05em] sm:text-7xl">How can we{`\n`}help you?</h1><p className="mx-auto mt-6 max-w-2xl text-base leading-7 text-[#aeb5d8]">{site.heroSubtitle}</p><div className="mx-auto mt-8 max-w-2xl"><SearchBox site={site} query={query} setQuery={setQuery} dark /></div><div className="mx-auto mt-10 grid max-w-2xl grid-cols-3 gap-3"><div><strong className="block text-2xl sm:text-3xl">10M+</strong><span className="text-xs text-[#aeb5d8]">Users Helped</span></div><div><strong className="block text-2xl sm:text-3xl">&lt;2min</strong><span className="text-xs text-[#aeb5d8]">Avg Response</span></div><div><strong className="block text-2xl sm:text-3xl">98%</strong><span className="text-xs text-[#aeb5d8]">Satisfaction</span></div></div></div></section>
      <section id="connect" className="bg-[#131733] px-5 py-12 sm:px-8 lg:py-16"><div className="mx-auto max-w-7xl"><p className="text-sm font-semibold text-[#19d3ae]">Support</p><h2 className="mt-2 text-3xl font-bold">Choose Your Support Path</h2><p className="mt-3 max-w-2xl text-[#aeb5d8]">Get the help you need, the way you prefer. Premium support for TWT holders or free assistance for everyone.</p><div className="mt-8 grid gap-5 lg:grid-cols-2"><article className="rounded-2xl border border-[#6d4aff] bg-gradient-to-br from-[#28205a] to-[#171b38] p-7"><span className="rounded-full bg-[#6d4aff] px-3 py-1 text-xs font-bold">Premium</span><p className="mt-5 text-sm font-semibold text-[#19d3ae]">Jump the queue</p><h3 className="mt-2 text-2xl font-bold">Priority Support</h3><p className="mt-3 text-sm leading-6 text-[#aeb5d8]">Get expedited responses within minutes. Exclusive for TWT holders with 50+ locked tokens.</p><div className="mt-6 flex gap-3"><a href="#wallet" className="rounded-full bg-[#19d3ae] px-5 py-2.5 text-sm font-bold text-[#0d1024]">Connect Wallet</a><a href="#learn" className="rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold">Learn more</a></div></article><article className="rounded-2xl border border-white/10 bg-[#171b38] p-7"><span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">Free Support</span><h3 className="mt-7 text-2xl font-bold">AI-powered help for everyone</h3><p className="mt-3 text-sm leading-6 text-[#aeb5d8]">Get help from our AI-powered chatbot or submit a ticket to our support team.</p><a href="#chat" className="mt-6 inline-flex rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#171b38]">Start Chat</a></article></div></div></section>
      <section id="trending" className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-16"><div className="flex items-end justify-between"><div><p className="text-sm font-semibold text-[#19d3ae]">Most searched questions this week</p><h2 className="mt-2 text-3xl font-bold">Trending Topics</h2></div><a href="#all" className="hidden text-sm font-semibold text-[#19d3ae] sm:inline">View all</a></div><div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{site.articles.map((article, index) => <a key={article.id} href="#article" className="rounded-xl border border-white/10 bg-[#171b38] p-5 transition hover:-translate-y-1 hover:border-[#6d4aff]"><span className="text-xs font-bold uppercase tracking-wide text-[#19d3ae]">{site.categories[index]}</span><h3 className="mt-3 font-semibold">{article.title}</h3><p className="mt-2 text-sm text-[#aeb5d8]">Learn the step-by-step process and recommended next actions.</p></a>)}</div></section>
      <section className="bg-gradient-to-r from-[#1b2050] to-[#171b38] px-5 py-12 sm:px-8 lg:py-16"><div className="mx-auto flex max-w-7xl flex-col justify-between gap-7 sm:flex-row sm:items-center"><div><p className="text-sm font-semibold text-[#19d3ae]">TWT Utility Program</p><h2 className="mt-2 text-3xl font-bold">Unlock Premium Benefits</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-[#aeb5d8]">Hold at least 50 locked TWT to access priority support, exclusive features, and premium content.</p></div><a href="#get-started" className="shrink-0 rounded-full bg-[#19d3ae] px-6 py-3 text-center text-sm font-bold text-[#0d1024]">Get Started</a></div></section>
    </main>
    <footer className="border-t border-white/10 px-5 py-8 text-center text-sm text-[#aeb5d8] sm:px-8">TWT Support · Premium support and exclusive services</footer>
  </div>;
}

export function SupportSitePreview({ site, compact = false }: { site: SupportSite; compact?: boolean }) {
  const variant = site.templateId;
  return <div style={{ background: site.branding.background, color: site.branding.text, fontFamily: `${site.branding.font}, ui-sans-serif, system-ui` }} className="min-h-full min-w-0 max-w-full overflow-x-hidden break-words">{variant === "aura-fintech" ? <AppleLayout site={site} /> : variant === "orbit-crypto-saas" ? <BinanceLayout site={site} /> : variant === "routecare" ? <BydLayout site={site} /> : variant === "wells-fargo-help" ? <WellsFargoLayout site={site} /> : variant === "cartwise" ? <BitcoinLayout site={site} /> : variant === "clarity-docs" ? <BitsoLayout site={site} /> : variant === "summit-corporate" ? <ChangellyLayout site={site} /> : variant === "plainhelp" ? <CashAppLayout site={site} /> : variant === "nightshift" ? <BlockchainLayout site={site} /> : variant === "zelle-contact" ? <ZelleLayout site={site} /> : variant === "luno-help" ? <LunoLayout site={site} /> : variant === "metamask-help" ? <MetamaskLayout site={site} /> : variant === "paypal-help" ? <PaypalLayout site={site} /> : variant === "twt-support" ? <TwtSupportLayout site={site} /> : <GenericPreview site={site} compact={compact} />}</div>;
}
