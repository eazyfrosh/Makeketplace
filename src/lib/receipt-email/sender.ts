import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";

/** One administrator-controlled identity; browser fields never choose From. */
export function getSharedEmailSender() {
  const parsed = z.string().trim().toLowerCase().email().max(254).safeParse(
    process.env.EMAIL_FLASH_FROM ?? "noreply@officalmail.org",
  );
  if (!parsed.success || /[\r\n<>]/.test(parsed.data)) return null;
  const address = parsed.data;
  return {
    address,
    displayName: "EazyTool",
    replyTo: address,
    scope: `email_flash_${createHash("sha256").update(address).digest("hex").slice(0, 32)}`,
  };
}
