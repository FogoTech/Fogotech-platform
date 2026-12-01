import type { Metadata, Viewport } from "next";

/** Makes portal pages installable as the FogoTech app (home-screen icon, full screen). */
export const appMetadata: Metadata = {
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "FogoTech", statusBarStyle: "default" },
  icons: { icon: "/app/icon-192.png", apple: "/app/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const appViewport: Viewport = {
  themeColor: "#ffffff",
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
};
