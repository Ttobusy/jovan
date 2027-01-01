import type { NextConfig } from "next";

/** Stops a Vercel build that would go live against the wrong database or leak a secret key. */
function checkDatabaseSettings() {
  if (!process.env.VERCEL) return;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
  if (url !== "https://rgbkfzdqllvlwphnhdds.supabase.co") throw new Error("NEXT_PUBLIC_SUPABASE_URL is not BizLedger's database address.");
  if (key.startsWith("sb_publishable_")) return;
  let claims: { role?: string; ref?: string } = {};
  try {
    claims = JSON.parse(Buffer.from(key.split(".")[1] ?? "", "base64url").toString());
  } catch {}
  if (claims.role !== "anon" || claims.ref !== "rgbkfzdqllvlwphnhdds") throw new Error("NEXT_PUBLIC_SUPABASE_ANON_KEY must be BizLedger's publishable key.");
}
checkDatabaseSettings();

const nextConfig: NextConfig = {
  // Cache Components conflicts with Supabase SSR session loading
  // (Date.now() during prerender), so it is off for this app.
  cacheComponents: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
