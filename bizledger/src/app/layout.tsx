import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: {
    default: "BizLedger - Know your numbers",
    template: "%s | BizLedger",
  },
  description:
    "Track sales, expenses, stock, debts and profit in one place. Built for small businesses that do not have an accountant.",
  openGraph: {
    title: "BizLedger",
    description: "Sales, expenses, stock, debts and profit - in plain language.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b2545",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

/** Applies the saved theme before paint so there is no flash. */
const themeScript = `try{
  var t=localStorage.getItem('bl-theme');
  var dark=t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches);
  if(dark)document.documentElement.classList.add('dark');
}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
