import { cn } from "@/lib/utils"
import type { Metadata, Viewport } from 'next'
import { preconnect } from 'react-dom'
import localFont from 'next/font/local'
import { AuthCallbackHandler } from '@/components/auth-callback-handler'
import { AuthProvider } from '@/components/auth-provider'
import { ThemeProvider } from '@/components/theme-provider'
import { GamificationProvider } from '@/components/gamification-provider'
import { Toaster } from '@/components/ui/sonner'
import { FeedbackButton } from '@/components/FeedbackButton'
import { ConsentProvider } from '@/components/consent/consent-provider'
import { SigningOutCover } from '@/components/auth/signing-out-cover'
import { BfcacheAuthGuard } from '@/components/auth/bfcache-auth-guard'
import { ServiceWorkerRegister } from '@/components/pwa/service-worker-register'
import './globals.css'

const nunito = localFont({
  src: './fonts/nunito/Nunito-Variable-latin.woff2',
  variable: '--font-nunito',
  weight: '400 800',
  display: 'swap',
  // Single DS-1 face for body and headings (LCP text included).
  preload: true,
})
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://gamejamcrew.com'

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    template: '%s | GameJamCrew',
    default: 'GameJamCrew | Find your perfect Game Jam Squad',
  },
  description:
    'Looking for a game jam squad? GameJamCrew helps you find the perfect teammates, filter by experience, and build your dream squad for your next game jam.',
  keywords: ['game jam team', 'find team for game jam', 'game jam recruitment', 'gamedev team builder', 'indie game team'],
  openGraph: {
    type: 'website',
    siteName: 'GameJamCrew',
    title: 'GameJamCrew | Find your perfect Game Jam Squad',
    description: 'Looking for a game jam squad? GameJamCrew helps you find the perfect teammates, filter by experience, and build your dream squad for your next game jam.',
    images: ['/og-image.png'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'GameJamCrew | Find your perfect Game Jam Squad',
    description: 'Looking for a game jam squad? GameJamCrew helps you find the perfect teammates, filter by experience, and build your dream squad for your next game jam.',
    images: ['/og-image.png'],
  },
  generator: 'v0.app',
  /* Icônes : app/icon.svg (gamepad) et app/favicon.ico utilisés automatiquement par Next.js */
  // PWA-1: installable app. The manifest is served at /manifest.webmanifest (app/manifest.ts).
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "GameJamCrew",
    // "default": opaque status bar that follows the theme, so page content never sits under it.
    statusBarStyle: "default",
  },
  icons: {
    // Keeps the existing app/icon.svg favicon, which Next skips once metadata.icons is set.
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F3ECDD' },
    { media: '(prefers-color-scheme: dark)', color: '#10111A' },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
    preconnect(process.env.NEXT_PUBLIC_SUPABASE_URL, { crossOrigin: 'anonymous' })
  }
  return (
    <html lang="en" suppressHydrationWarning className="scroll-styled">
      <body
        className={cn(nunito.variable, "font-sans antialiased")}
      >
        <a
          href="#main-content"
          className="sr-only focus-visible:m-0 focus-visible:w-auto focus-visible:overflow-visible focus-visible:whitespace-nowrap focus-visible:[clip-path:none] focus-visible:fixed focus-visible:left-4 focus-visible:top-4 focus-visible:z-(--z-cover) focus-visible:inline-flex focus-visible:h-11 focus-visible:items-center focus-visible:rounded-lg focus-visible:border focus-visible:border-border focus-visible:bg-card focus-visible:px-4 focus-visible:text-base focus-visible:font-bold focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Skip to main content
        </a>
        {/* S1: GA4, GTM and Vercel Analytics load from ConsentProvider only after consent,
            and only on the production deployment (VERCEL_ENV is a Vercel system variable,
            read here on the server; unset locally, "preview" on preview deployments). */}
        <ConsentProvider analyticsEnabled={process.env.VERCEL_ENV === 'production'}>
          <ThemeProvider attribute="class" defaultTheme="dark">
            <AuthProvider>
              <GamificationProvider>
                <AuthCallbackHandler />
                {children}
                <Toaster richColors position="bottom-right" closeButton />
                <SigningOutCover />
                <BfcacheAuthGuard />
                <ServiceWorkerRegister />
              </GamificationProvider>
            </AuthProvider>
          </ThemeProvider>
          <FeedbackButton />
        </ConsentProvider>
      </body>
    </html>
  )
}
