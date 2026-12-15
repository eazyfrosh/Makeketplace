import { randomUUID } from "node:crypto";

import { BlobAccessError, BlobError, BlobStoreNotFoundError, put } from "@vercel/blob";
import { NextResponse } from "next/server";

import { checkLogisticsWriteAccess } from "@/lib/logistics/access";
import { verifyCaller } from "@/lib/licensing/verify-auth";
import { SHIPMENT_IMAGE_MAX_UPLOAD_BYTES, SHIPMENT_IMAGE_TYPES } from "@/lib/logistics/image-policy";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const caller = await verifyCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const accessError = await checkLogisticsWriteAccess(caller);
  if (accessError) return accessError;

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Choose a package image to upload." }, { status: 400 });
  }

  const extension = SHIPMENT_IMAGE_TYPES.get(file.type);
  if (!extension) {
    return NextResponse.json({ error: "Only JPG, PNG and WebP images are allowed." }, { status: 415 });
  }
  if (file.size <= 0 || file.size > SHIPMENT_IMAGE_MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "This picture is too large to upload. Choose it again to prepare a smaller copy.", code: "PACKAGE_IMAGE_TOO_LARGE" }, { status: 413 });
  }
  const hasLegacyToken = Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
  const hasManagedStore = Boolean(process.env.BLOB_STORE_ID?.trim());
  // Vercel can provide identity through request context, without an env token.
  // Let the SDK resolve/refresh it and enforce authorization. Never inspect
  // client headers or copy a runtime token into options, responses or logs.
  if (!hasLegacyToken && !hasManagedStore) {
    console.error("[logistics/content-image] Blob storage is not configured");
    return NextResponse.json({ error: "Package image uploads are temporarily unavailable. You can still create the shipment without a picture.", code: "PACKAGE_IMAGE_STORAGE_UNAVAILABLE" }, { status: 503 });
  }

  try {
    const blob = await put(
      `logistics/${caller.uid}/shipment-content/${randomUUID()}.${extension}`,
      file,
      { access: "public", contentType: file.type, addRandomSuffix: false, abortSignal: AbortSignal.timeout(20_000) },
    );
    return NextResponse.json({ url: blob.url });
  } catch (error) {
    const missingIdentity = error instanceof BlobError && error.message.startsWith("Vercel Blob: No blob credentials found.");
    const unavailable = missingIdentity || error instanceof BlobAccessError || error instanceof BlobStoreNotFoundError;
    console.error("[logistics/content-image] upload failed", { reason: missingIdentity ? "blob_identity_unavailable" : unavailable ? "blob_store_access_rejected" : "blob_upload_failed" });
    return NextResponse.json({ error: unavailable ? "Package image uploads are temporarily unavailable. You can still create the shipment without a picture." : "The package image could not be uploaded. Please try again.", code: unavailable ? "PACKAGE_IMAGE_STORAGE_UNAVAILABLE" : "PACKAGE_IMAGE_UPLOAD_FAILED" }, { status: 503 });
  }
}
