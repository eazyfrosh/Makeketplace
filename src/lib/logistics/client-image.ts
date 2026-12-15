"use client";

import { SHIPMENT_IMAGE_MAX_SOURCE_BYTES, SHIPMENT_IMAGE_MAX_UPLOAD_BYTES, SHIPMENT_IMAGE_TYPES } from "./image-policy";

async function decodeImage(file: File) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch { /* Older mobile browsers may decode the same file through an image element. */ }
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("This picture could not be read. Choose a different JPG, PNG or WebP image."));
      image.src = url;
    });
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch (error) { URL.revokeObjectURL(url); throw error; }
}

/** Preserve small originals; resize larger photos before they reach a function. */
export async function prepareShipmentContentImage(file: File): Promise<File> {
  if (!SHIPMENT_IMAGE_TYPES.has(file.type)) throw new Error("Choose a JPG, PNG or WebP image.");
  if (file.size <= 0 || file.size > SHIPMENT_IMAGE_MAX_SOURCE_BYTES) throw new Error("The package image must be between 1 byte and 5 MB.");
  if (file.size <= SHIPMENT_IMAGE_MAX_UPLOAD_BYTES) return file;

  const image = await decodeImage(file);
  try {
    if (!image.width || !image.height) throw new Error("This picture could not be read. Try a different image.");
    const scale = Math.min(1, 2048 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not prepare this picture. Try a smaller image.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image.source, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob || blob.size > SHIPMENT_IMAGE_MAX_UPLOAD_BYTES) throw new Error("This picture could not be reduced for upload. Try a smaller image.");
    return new File([blob], "package-image.jpg", { type: "image/jpeg" });
  } finally { image.release(); }
}
