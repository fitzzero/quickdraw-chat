import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { AppRoot } from "../providers/AppRoot";
import { SITE_NAME, SITE_PICTURE, SITE_TAGLINE_LONG, SITE_TITLE, siteUrl } from "../lib/site";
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

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: SITE_TITLE,
  description: TAGLINE,
  applicationName: SITE_NAME,
  manifest: "/site.webmanifest",
  appleWebApp: {
    capable: true,
    // Opaque status bar ("black", never "black-translucent"): translucent
    // shifts iOS fixed-position origins by the top inset and breaks dvh in
    // standalone mode.
    statusBarStyle: "black",
    title: SITE_NAME,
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
    title: SITE_NAME,
    description: TAGLINE,
    siteName: SITE_NAME,
    type: "website",
    images: [{ url: SITE_PICTURE, width: 1200, height: 630, alt: SITE_TITLE }],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_NAME,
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
