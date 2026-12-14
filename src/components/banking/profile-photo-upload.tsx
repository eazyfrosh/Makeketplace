"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ProfilePhotoUpload({ photoURL, name, onSave }: {
  photoURL?: string;
  name: string;
  onSave: (file: File | null) => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => { if (selected) URL.revokeObjectURL(selected.url); }, [selected]);

  function choose(file?: File) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setError("Choose a JPG, PNG or WebP picture."); return; }
    if (!file.size || file.size > 2 * 1024 * 1024) { setError("Choose a picture of 2 MB or smaller."); return; }
    setError("");
    setSelected({ file, url: URL.createObjectURL(file) });
  }

  async function save(remove = false) {
    setBusy(true); setError("");
    try { await onSave(remove ? null : selected!.file); setSelected(null); }
    catch (error) { setError(error instanceof Error ? error.message : "Your picture could not be saved. Try again."); }
    finally { setBusy(false); }
  }

  const source = selected?.url ?? photoURL;
  return <section aria-label="Profile picture" className="rounded-2xl border bg-muted/20 p-4">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-background bg-primary/10 shadow-sm">
        {/* Small local/server-processed avatar; no optimizer or public upload URL is needed. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {source ? <img src={source} alt={`${name || "Banking account"} profile picture`} className="size-full object-cover" /> : <UserRound className="size-10 text-primary" aria-hidden="true" />}
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold">Profile picture</h3>
        <p className="mt-1 text-sm text-muted-foreground">Choose a picture for this banking profile. It appears on your NovaBank dashboard.</p>
        <p id="profile-photo-help" className="mt-1 text-xs text-muted-foreground">JPG, PNG or WebP · Up to 2 MB · Cropped to a square</p>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose profile picture" aria-describedby="profile-photo-help" className="sr-only" disabled={busy} onChange={event => { choose(event.target.files?.[0]); event.target.value = ""; }} />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}><Camera className="size-4" />{photoURL ? "Change picture" : "Upload picture"}</Button>
          {selected && <>
            <Button type="button" size="sm" disabled={busy} onClick={() => save()}>{busy && <Loader2 className="size-4 animate-spin" />}Save picture</Button>
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => { setSelected(null); setError(""); }}>Cancel</Button>
          </>}
          {!selected && photoURL && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => save(true)}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}Remove picture</Button>}
        </div>
      </div>
    </div>
    {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
    {busy && <p role="status" className="mt-3 text-sm text-muted-foreground">Saving your picture…</p>}
  </section>;
}
