import "server-only";
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getBankingProfile } from "@/lib/banking/store";
import { verifyCaller } from "@/lib/banking/verify-auth";
import { DemoChatError, validDemoProfileId, getDemoChat, readDemoChatBody, updateDemoChat } from "./demo-support-store";

const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
function connectorAuthorized(request: Request) {
  const expected = process.env.NOVABANK_SSO_SHARED_SECRET, actual = request.headers.get("x-sso-secret");
  if (!expected || !actual) return false;
  const a = Buffer.from(expected), b = Buffer.from(actual);
  return a.length === b.length && timingSafeEqual(a, b);
}
export async function handleDemoSupport(request: Request, visitor = false) {
  try {
    let profileId: string;
    if (visitor) {
      if (!connectorAuthorized(request)) return reply({ error: "Unauthorized." }, 401);
      const id = request.headers.get("x-demo-profile");
      if (!validDemoProfileId(id)) return reply({ error: "Invalid demo profile." }, 400);
      profileId = id;
    } else {
      const caller = await verifyCaller(request);
      if (!caller) return reply({ error: "Sign in to your EazyTool banking profile to open its inbox." }, 401);
      profileId = caller.uid;
    }
    // Both identities are resolved on the server. Body/query IDs and sender claims are ignored.
    const profile = await getBankingProfile(profileId);
    if (!profile) return reply({ error: "Banking profile not found." }, 404);
    const ownerUserId = profile.ownerUserId ?? profile.userId;
    const sender = visitor ? "customer" : "support";
    if (request.method === "GET") return reply(await getDemoChat(profileId, ownerUserId, sender, new URL(request.url)));
    return reply(await updateDemoChat(profileId, ownerUserId, sender, await readDemoChatBody(request)));
  } catch (error) {
    return reply({ error: error instanceof DemoChatError ? error.message : "Demo chat could not be reached. Please try again." }, error instanceof DemoChatError ? error.status : 503);
  }
}
