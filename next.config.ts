import type { NextConfig } from "next";

/**
 * Production CSP is the frozen baseline. Preview-only additions (Vercel Toolbar)
 * are appended when VERCEL_ENV === "preview". The value is read here in config,
 * never from a .env file in application code.
 */
export function contentSecurityPolicy(env = process.env.VERCEL_ENV): string {
  const isPreview = env === "preview"
  return [
    "default-src 'self'",
    [
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://va.vercel-scripts.com https://www.googletagmanager.com",
      isPreview ? "https://vercel.live" : "",
    ].filter(Boolean).join(" "),
    [
      "style-src 'self' 'unsafe-inline'",
      isPreview ? "https://vercel.live" : "",
    ].filter(Boolean).join(" "),
    "img-src 'self' data: blob: https:",
    [
      "font-src 'self' data:",
      isPreview ? "https://vercel.live https://assets.vercel.com" : "",
    ].filter(Boolean).join(" "),
    [
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://va.vercel-scripts.com https://vitals.vercel-insights.com https://www.google-analytics.com https://*.google-analytics.com https://www.googletagmanager.com",
      isPreview ? "https://vercel.live wss://ws-us3.pusher.com" : "",
    ].filter(Boolean).join(" "),
    [
      "frame-src https://www.googletagmanager.com",
      isPreview ? "https://vercel.live" : "",
    ].filter(Boolean).join(" "),
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ")
}

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.discordapp.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "api.dicebear.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "img.itch.zone",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "cdn.itch.io",
        pathname: "/**",
      },
    ],
  },
  // Permanent aliases: these paths have no page and must not shadow /api/jams.
  // 308 keeps the method (unlike 301) and tells browsers the move is lasting.
  async redirects() {
    return [
      { source: "/me", destination: "/dashboard?hub=me", permanent: true },
      { source: "/jams", destination: "/teams", permanent: true },
    ]
  },
  async headers() {
    return [
      {
        // PWA-2: always revalidate the service worker script so updates ship promptly.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy(),
          },
        ],
      },
    ]
  },
};

export default nextConfig;
