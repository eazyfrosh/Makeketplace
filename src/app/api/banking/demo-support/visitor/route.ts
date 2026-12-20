import { handleDemoSupport } from "@/lib/banking/demo-support-route";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = (request: Request) => handleDemoSupport(request, true);
export const POST = (request: Request) => handleDemoSupport(request, true);
