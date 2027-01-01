import type { MetadataRoute } from "next";

const BASE = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/pricing", "/about", "/demo", "/login", "/signup", "/forgot-password"],
      disallow: ["/admin", "/dashboard", "/sales", "/inventory", "/expenses", "/debts", "/reports", "/settings", "/onboarding", "/more", "/payroll", "/connect", "/api"],
    },
    sitemap: `${BASE}/sitemap.xml`,
    host: BASE,
  };
}
