import { NextResponse } from "next/server";
import { verifyCaller } from "@/lib/banking/verify-auth";
import { verifyBankingSession } from "@/lib/banking/session";
import { getBankingProfile, saveBankingProfilePhoto } from "@/lib/banking/store";
import { prepareProfilePhoto } from "@/lib/banking/profile-photo";
import { syncUserToNovaBank } from "@/lib/banking/novabank-sync";

export const runtime = "nodejs";

async function save(request: Request, remove: boolean) {
  const caller = await verifyCaller(request);
  if (!caller || !(await verifyBankingSession(request, caller.uid))) return NextResponse.json({ error: "Banking sign-in required." }, { status: 401 });
  const profile = await getBankingProfile(caller.uid);
  if (!profile?.passwordHash) return NextResponse.json({ error: "Banking profile not found." }, { status: 404 });
  if (Number(request.headers.get("content-length")) > 2 * 1024 * 1024 + 16_384) return NextResponse.json({ error: "Choose a picture of 2 MB or smaller." }, { status: 413 });
  let photo;
  try {
    if (remove) photo = { photoURL: "", photoUpdatedAt: new Date().toISOString() };
    else {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return NextResponse.json({ error: "Choose a picture to upload." }, { status: 400 });
      photo = await prepareProfilePhoto(file);
    }
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Choose a valid picture." }, { status: 400 });
  }
  try { await saveBankingProfilePhoto(caller.uid, photo); }
  catch { return NextResponse.json({ error: "Your picture could not be saved. Please try again." }, { status: 500 }); }
  // Local success is preserved when the other app is unavailable. The next
  // account refresh/SSO handoff reconciles this version without another upload.
  let synced = false;
  try { synced = (await syncUserToNovaBank(caller.uid)).ok; } catch { /* Reconcile on next read. */ }
  return NextResponse.json({ ...photo, novaBankSynced: synced, syncWarning: synced ? null : "Picture saved in EazyTool. NovaBank will retry synchronization when you refresh or open its dashboard." }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) { return save(request, false); }
export async function DELETE(request: Request) { return save(request, true); }
