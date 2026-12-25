import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { AppRoot } from "../providers/AppRoot";
import { SITE_TAGLINE_LONG } from "../lib/site";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
// Not preloaded: only the landing page's code blocks use it. When the browser
// fetches it there depends on the browser and the screen (see QuickStart).
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  preload: false,
});

const TAGLINE = SITE_TAGLINE_LONG;

/**
 * The site's public origin, which makes the social previews' URLs (the
 * OpenGraph image) absolute: NEXT_PUBLIC_SITE_URL, else the Vercel
 * project's production domain, else this machine. A bare host (the shape
 * of Vercel's variable) is taken as https.
 */
function siteUrl(): URL {
  // an empty value (a Docker build argument left unset) counts as none
  const configured = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ].find((value) => value !== undefined && value !== "");
  if (configured === undefined) return new URL("http://localhost:3000");
  return new URL(/^https?:\/\//iu.test(configured) ? configured : `https://${configured}`);
}

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: "Quickdraw — Realtime Fullstack Starter",
  description: TAGLINE,
  applicationName: "Quickdraw",
  manifest: "/site.webmanifest",
  appleWebApp: {
    capable: true,
    // Opaque status bar ("black", never "black-translucent"): translucent
    // shifts iOS fixed-position origins by the top inset and breaks dvh in
    // standalone mode.
    statusBarStyle: "black",
    title: "Quickdraw",
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-96x96.png", sizes: "96x96", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
    shortcut: "/favicon.ico",
  },
  openGraph: {
    title: "Quickdraw",
    description: TAGLINE,
    siteName: "Quickdraw",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Quickdraw",
    description: TAGLINE,
  },
};

export const viewport: Viewport = {
  themeColor: "#16161e",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>): React.ReactElement {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body>
        <AppRoot>{children}</AppRoot>
      </body>
    </html>
  );
}
