import type { MetadataRoute } from "next";

// The Parallax mark (components/brand/logo.tsx) rendered at 192 and 512 px.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Parallax",
    short_name: "Parallax",
    description: "Marketing control center: App Store positions, Search Console, crawl health",
    start_url: "/projects",
    display: "standalone",
    theme_color: "#FFFFFF",
    background_color: "#FFFFFF",
    icons: [
      { src: "/brand/parallax-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/parallax-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
