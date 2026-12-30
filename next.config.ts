import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // geolocation=(self): the Best card "Location" view asks for location on Stackwell's own pages only.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  // Every authenticated page is per-user and dynamic, so the Cache Components
  // model (static shells + Suspense holes) buys nothing here. See docs/ARCHITECTURE.md.
  serverExternalPackages: ["@electric-sql/pglite", "pg", "nodemailer"],
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    // Development only: lets the Expo web preview (localhost:8095) call the app API. Never in production.
    const devCors = process.env.NODE_ENV === "production" ? [] : ["/api/mobile/:path*", "/api/extension/offers"].map((source) => ({
      source, headers: [{ key: "Access-Control-Allow-Origin", value: "http://localhost:8095" }, { key: "Access-Control-Allow-Headers", value: "Authorization, Content-Type" }, { key: "Access-Control-Allow-Methods", value: "GET, POST, DELETE, OPTIONS" }],
    }));
    return [{ source: "/:path*", headers: securityHeaders }, ...devCors];
  },
};

export default nextConfig;
