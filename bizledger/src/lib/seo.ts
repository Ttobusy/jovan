import type { Metadata } from "next";

const SITE = "BizLedger";

export const OG_IMAGE = {
  url: "/og.png",
  width: 1200,
  height: 630,
  alt: "BizLedger - Write the sale once. Stock, cash, profit and debts follow.",
} as const;

/** Consistent title, description, Open Graph, Twitter card and canonical URL per page. */
export function pageMeta(title: string, description: string, path?: string): Metadata {
  return {
    title,
    description,
    openGraph: {
      title: `${title} | ${SITE}`,
      description,
      type: "website",
      ...(path ? { url: path } : {}),
      images: [OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | ${SITE}`,
      description,
      images: ["/og.png"],
    },
    ...(path ? { alternates: { canonical: path } } : {}),
  };
}
