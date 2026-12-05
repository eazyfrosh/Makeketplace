import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: __dirname,
  // firebase-admin (via @google-cloud/firestore's gRPC internals) breaks when
  // Next.js's server bundler tries to bundle it instead of letting Node
  // require it natively at runtime — a very common cause of serverless
  // functions that import it crashing instantly with no stack trace on
  // Vercel. Marking it external fixes that.
  serverExternalPackages: ["firebase-admin"],
  async headers() {
    return ["/auth/forgot-password", "/auth/reset-password"].map(source => ({ source, headers: [
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
    ] }));
  },
};

export default nextConfig;
