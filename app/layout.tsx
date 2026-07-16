import type { Metadata, Viewport } from "next";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  title: "Budget Ngani",
  description: "A calm, mobile-first household budget tracker.",
  applicationName: "Budget Ngani",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Budget Ngani",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
    apple: "/favicon.svg",
  },
  openGraph: {
    title: "Budget Ngani",
    description: "Your household budget, within reach.",
    type: "website",
    images: [{ url: "/og.png", width: 1731, height: 909, alt: "Budget Ngani household budget tracker" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Budget Ngani",
    description: "Your household budget, within reach.",
    images: ["/og.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f7f8" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><meta name="apple-mobile-web-app-capable" content="yes" /></head>
      <body>{children}</body>
    </html>
  );
}
