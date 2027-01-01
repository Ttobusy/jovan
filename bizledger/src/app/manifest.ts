import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BizLedger",
    short_name: "BizLedger",
    description:
      "Record sales, expenses, stock, debts and profit in plain language for small businesses.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#E9EDEA",
    theme_color: "#0E3B2E",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
