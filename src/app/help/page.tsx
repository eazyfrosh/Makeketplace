import type { Metadata } from "next";
import { HelpCenter } from "@/components/guides/help-center";

export const metadata: Metadata = { title: "Step-by-step guides", description: "Learn how to use EazyTool and each service, one clear step at a time.", alternates: { canonical: "/help" } };
export default function HelpPage() {
  return <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8"><p className="text-sm font-medium text-primary">EazyTool guide center</p><h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-5xl">What would you like to do?</h1><p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground">Find a tool, follow its numbered instructions, and use the links to reach the right screen. Start with one task at a time.</p><HelpCenter /></div>;
}
