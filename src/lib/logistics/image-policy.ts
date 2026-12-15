export const SHIPMENT_IMAGE_MAX_SOURCE_BYTES = 5 * 1024 * 1024;
// Leave room for multipart headers below Vercel's standard function-body limit.
export const SHIPMENT_IMAGE_MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const SHIPMENT_IMAGE_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
