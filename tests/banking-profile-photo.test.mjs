import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";
import sharp from "sharp";

const requireNode = createRequire(import.meta.url);
function load(file, dependencies = {}, extra = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, {
    exports, Buffer, File, Date, Request, Response, console, global: {},
    require: id => id === "server-only" ? {} : id === "sharp" ? sharp : id.startsWith("node:") ? requireNode(id) : dependencies[id], ...extra,
  });
  return exports;
}
const photos = load("../src/lib/banking/profile-photo.ts");
const png = await sharp({ create: { width: 700, height: 500, channels: 3, background: "#0d8be8" } }).withMetadata({ exif: { IFD0: { Artist: "Private demo metadata" } } }).png().toBuffer();

test("uploads are decoded, square-cropped, compressed and stripped of metadata", async () => {
  const photo = await photos.prepareProfilePhoto(new File([png], "portrait.png", { type: "image/png" }));
  const metadata = await sharp(Buffer.from(photo.photoURL.split(",")[1], "base64")).metadata();
  assert.equal(metadata.format, "jpeg"); assert.equal(metadata.width, 256); assert.equal(metadata.height, 256);
  assert.equal(metadata.exif, undefined); assert.equal(metadata.xmp, undefined);
  assert.ok(photo.photoURL.length < 90000);
  assert.equal(photos.parseProfilePhoto(photo).photoURL, photo.photoURL);
});

test("invalid, oversized, disguised and active image formats are rejected", async () => {
  for (const file of [
    new File([], "empty.png", { type: "image/png" }),
    new File([Buffer.alloc(2 * 1024 * 1024 + 1)], "large.png", { type: "image/png" }),
    new File([png], "not-a-jpeg.jpg", { type: "image/jpeg" }),
    new File(["<svg onload='alert(1)'/>"], "active.svg", { type: "image/svg+xml" }),
    new File(["not an image"], "fake.png", { type: "image/png" }),
  ]) await assert.rejects(photos.prepareProfilePhoto(file));
  assert.throws(() => photos.parseProfilePhoto({ photoURL: "https://example.test/image.jpg", photoUpdatedAt: new Date().toISOString() }));
  assert.throws(() => photos.parseProfilePhoto({ photoURL: "javascript:alert(1)", photoUpdatedAt: new Date().toISOString() }));
  assert.throws(() => photos.parseProfilePhoto({ photoURL: "", photoUpdatedAt: "bad date" }));
  assert.equal(photos.parseProfilePhoto(undefined), undefined);
});

function photoRoute({ caller = { uid: "profile-a" }, session = true, synced = true, saveError = false } = {}) {
  const saved = [];
  const route = load("../src/app/api/banking/profile/photo/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/banking/verify-auth": { verifyCaller: async () => caller },
    "@/lib/banking/session": { verifyBankingSession: async () => session },
    "@/lib/banking/store": { getBankingProfile: async () => ({ passwordHash: "private" }), saveBankingProfilePhoto: async (id, photo) => { if (saveError) throw Error("private DB error"); saved.push({ id, photo }); } },
    "@/lib/banking/profile-photo": photos,
    "@/lib/banking/novabank-sync": { syncUserToNovaBank: async () => ({ ok: synced }) },
  });
  return { ...route, saved };
}
function request() { const form = new FormData(); form.set("file", new File([png], "portrait.png", { type: "image/png" })); form.set("userId", "victim"); return new Request("http://localhost/api/banking/profile/photo", { method: "POST", body: form }); }

test("photo updates require both sign-ins and always use the active owned profile", async () => {
  for (const options of [{ caller: null }, { session: false }]) { const route = photoRoute(options); assert.equal((await route.POST(request())).status, 401); assert.equal(route.saved.length, 0); }
  const route = photoRoute(); const response = await route.POST(request());
  assert.equal(response.status, 200); assert.equal(route.saved[0].id, "profile-a");
  assert.equal((await response.json()).novaBankSynced, true);
  await route.DELETE(new Request("http://localhost", { method: "DELETE" }));
  assert.equal(route.saved[1].photo.photoURL, "");
});

test("sync failures preserve the saved photo and report pending; storage failures never report success", async () => {
  const route = photoRoute({ synced: false });
  const response = await route.POST(request()); const result = await response.json();
  assert.equal(response.status, 200); assert.equal(route.saved.length, 1); assert.equal(result.novaBankSynced, false); assert.ok(result.syncWarning);
  const failed = await photoRoute({ saveError: true }).POST(request());
  assert.equal(failed.status, 500); assert.doesNotMatch(await failed.text(), /private DB error/);
});

test("versioned photo patches preserve other fields and stale sync cannot restore a removed photo", async () => {
  const store = load("../src/lib/banking/store.ts", { "@/lib/licensing/admin-db": { adminDb: null }, "@/lib/banking/identity": {}, "@/lib/banking/transaction-edit": {}, "@/lib/banking/novabank-ledger": {} });
  await store.setBankingProfile({ userId: "profile-a", ownerUserId: "owner", passwordHash: "unchanged", firstName: "Demo" });
  const older = { photoURL: "old", photoUpdatedAt: "2026-12-01T00:00:00.000Z" }, newer = { photoURL: "", photoUpdatedAt: "2026-12-02T00:00:00.000Z" };
  await store.saveBankingProfilePhoto("profile-a", older); await store.saveBankingProfilePhoto("profile-a", newer); await store.saveBankingProfilePhoto("profile-a", older);
  const profile = await store.getBankingProfile("profile-a");
  assert.equal(profile.photoURL, ""); assert.equal(profile.passwordHash, "unchanged"); assert.equal(profile.firstName, "Demo");
  await assert.rejects(store.saveBankingProfilePhoto("other-profile", older));
});

test("connector sends only the selected profile photo, imports newer NovaBank edits and detects an old receiver", async () => {
  const original = await photos.prepareProfilePhoto(new File([png], "a.png", { type: "image/png" }));
  original.photoUpdatedAt = "2026-12-01T00:00:00.000Z";
  const newer = { photoURL: "", photoUpdatedAt: "2026-12-02T00:00:00.000Z" };
  let returned = newer; const saved = []; const requests = [];
  const sync = load("../src/lib/banking/novabank-sync.ts", {
    "@/lib/banking/profile-photo": photos,
    "@/lib/banking/store": { getBankingProfile: async () => ({ userId: "profile-a", ownerUserId: "owner", email: "demo@example.test", firstName: "Demo", lastName: "User", ...original }), repairStarterBankingData: async () => {}, getAccountForUser: async () => ({ id: "account-a", balance: 0 }), getAccountsForUser: async () => [], getDeletedTransactionsForUser: async () => [], getTransactionsForUser: async () => [], importNovaBankLedger: async () => {}, saveBankingProfilePhoto: async (id, photo) => saved.push({ id, photo }) },
  }, { process: { env: { NOVABANK_SSO_SHARED_SECRET: "private-test-secret" } }, AbortSignal, fetch: async (_url, options) => { requests.push(JSON.parse(options.body)); return Response.json({ token: "token", ledgerSyncVersion: 2, nativeLedger: { userId: "eazytool_profile-a" }, ...(returned ? { profilePhoto: returned } : {}) }); } });
  assert.equal((await sync.syncUserToNovaBank("profile-a")).ok, true);
  assert.equal(requests[0].profilePhoto.photoURL, original.photoURL); assert.equal(saved[0].id, "profile-a"); assert.equal(saved[0].photo.photoURL, "");
  returned = undefined; assert.equal((await sync.syncUserToNovaBank("profile-a")).ok, false);
});
