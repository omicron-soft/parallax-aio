import type { Metadata, Viewport } from "next";
import "./fonts";
import "./globals.css";
import { themeScript } from "@/lib/theme";

export const metadata: Metadata = {
  title: {
    default: "Parallax",
    template: "%s · Parallax",
  },
  description: "Self-hosted SEO monitoring: GSC, crawl health, Core Web Vitals",
  applicationName: "Parallax",
};

// Light and dark (Settings > Appearance); the browser chrome follows the system setting.
export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#14161b" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // data-theme is set by the script below before React hydrates, so React must not warn about it.
    <html lang="en" className="h-full" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="h-full font-sans">{children}</body>
    </html>
  );
}
