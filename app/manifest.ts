import type { MetadataRoute } from "next"

/**
 * PWA-1: web app manifest, served by Next.js at /manifest.webmanifest.
 * Colors match the dark theme (theme-color #10111A). Icons come from the existing
 * gamepad logo (app/icon.svg).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "GameJamCrew",
    short_name: "GameJamCrew",
    description:
      "Find your perfect Game Jam squad: connect with developers, artists, and designers and build your team for your next game jam.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#10111A",
    theme_color: "#10111A",
    lang: "en",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
}
