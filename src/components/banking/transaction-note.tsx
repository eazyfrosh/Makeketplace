import { Info, TriangleAlert } from "lucide-react";
import type { TransactionNoteType } from "@/lib/banking/types";
import { cn } from "@/lib/utils";

/** Plain text only: never render an editable message as HTML. */
export function TransactionNote({ note, noteType }: { note?: string; noteType?: TransactionNoteType }) {
  if (!note?.trim()) return null;
  const warning = noteType === "warning";
  const Icon = warning ? TriangleAlert : Info;
  const title = warning ? "Warning" : "Note";
  return <section aria-label={`Transaction ${title.toLowerCase()}`} className={cn("min-w-0 rounded-xl border p-4 text-sm", warning ? "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200" : "border-sky-500/25 bg-sky-500/10 text-sky-900 dark:text-sky-200")}>
    <p className="mb-1.5 flex items-center gap-2 font-semibold"><Icon className="size-4 shrink-0" aria-hidden="true" />{title}</p>
    <p className="whitespace-pre-wrap [overflow-wrap:anywhere] leading-6">{note}</p>
  </section>;
}
