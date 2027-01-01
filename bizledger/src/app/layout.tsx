import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Inter, Schibsted_Grotesk } from "next/font/google";
import { ServiceWorker } from "@/components/shell/service-worker";
import { OG_IMAGE } from "@/lib/seo";
import "./globals.css";

/* Latin Extended carries the naira sign. */
const body = Inter({ variable: "--font-body", subsets: ["latin", "latin-ext"] });
const heading = Schibsted_Grotesk({ variable: "--font-heading", subsets: ["latin", "latin-ext"] });

const description =
  "Record sales, expenses, stock, debts and profit in one place. Built for small businesses that do not have an accountant.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: {
    default: "BizLedger",
    template: "%s | BizLedger",
  },
  description,
  applicationName: "BizLedger",
  openGraph: {
    title: "BizLedger - Know your numbers",
    description,
    type: "website",
    siteName: "BizLedger",
    images: [OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: "BizLedger - Know your numbers",
    description,
    images: ["/og.png"],
  },
  icons: {
    icon: "/icon.svg",
    apple: "/apple-icon.png",
  },
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#0e3b2e",
  width: "device-width",
  initialScale: 1,
};

/** Applies the saved theme before paint so there is no flash. */
const themeScript = `try{
  var t=localStorage.getItem('bl-theme');
  var dark=t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches);
  if(dark)document.documentElement.classList.add('dark');
}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${body.variable} ${heading.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
