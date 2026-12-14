import "server-only";
import sharp from "sharp";

export interface ProfilePhoto { photoURL: string; photoUpdatedAt: string }
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const MAX_STORED_BYTES = 64 * 1024;
const mimeFormats = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" };

/** The sync contract accepts only small, server-generated JPEGs, never remote URLs. */
export function parseProfilePhoto(value: unknown): ProfilePhoto | undefined {
  if (value === undefined) return undefined;
  const photo = value as Partial<ProfilePhoto> | null;
  if (!photo || typeof photo.photoURL !== "string" || typeof photo.photoUpdatedAt !== "string" ||
      !Number.isFinite(Date.parse(photo.photoUpdatedAt)) || new Date(photo.photoUpdatedAt).toISOString() !== photo.photoUpdatedAt ||
      Date.parse(photo.photoUpdatedAt) > Date.now() + 300_000) throw new Error("Invalid profile photo.");
  if (photo.photoURL) {
    if (photo.photoURL.length > 90_000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo.photoURL)) throw new Error("Invalid profile photo.");
    const encoded = photo.photoURL.slice("data:image/jpeg;base64,".length);
    const bytes = Buffer.from(encoded, "base64");
    if (bytes.length > MAX_STORED_BYTES || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff ||
        bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9 || bytes.toString("base64") !== encoded) throw new Error("Invalid profile photo.");
  }
  return { photoURL: photo.photoURL, photoUpdatedAt: photo.photoUpdatedAt };
}

export async function prepareProfilePhoto(file: File): Promise<ProfilePhoto> {
  if (!(file.type in mimeFormats)) throw new Error("Choose a JPG, PNG or WebP picture.");
  if (file.size <= 0 || file.size > MAX_PHOTO_BYTES) throw new Error("Choose a picture of 2 MB or smaller.");
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 16_000_000, failOn: "warning" });
    const metadata = await image.metadata();
    if (metadata.format !== mimeFormats[file.type as keyof typeof mimeFormats] || (metadata.pages ?? 1) > 1) throw new Error("Invalid image.");
    // Re-encoding strips EXIF/location metadata and excludes active image formats.
    const bytes = await image.rotate().resize(256, 256, { fit: "cover" }).flatten({ background: "#ffffff" }).jpeg({ quality: 80 }).toBuffer();
    return parseProfilePhoto({ photoURL: `data:image/jpeg;base64,${bytes.toString("base64")}`, photoUpdatedAt: new Date().toISOString() })!;
  } catch {
    throw new Error("This picture could not be processed. Try a different JPG, PNG or WebP picture.");
  }
}
