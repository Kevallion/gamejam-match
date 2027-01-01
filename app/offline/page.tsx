import type { Metadata } from "next"
import Link from "next/link"
import { WifiOff } from "lucide-react"
import { OfflineRetryButton } from "./retry-button"

export const metadata: Metadata = {
  title: "Offline",
  robots: { index: false, follow: false },
}

/**
 * PWA-1: offline fallback page. Static, no data fetching, no remote assets:
 * it only uses the self-hosted Nunito from the root layout and theme tokens.
 * The service worker owner decides how to precache and serve it.
 */
export default function OfflinePage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-dvh flex-col items-center justify-start bg-background px-4 pt-4 pb-16 text-center text-foreground sm:pt-16"
    >
      <div className="flex w-full max-w-md flex-col items-center gap-3">
        <WifiOff className="size-8 text-teal [@media(max-height:640px)]:hidden" aria-hidden strokeWidth={1.75} />
        <h1 className="text-balance text-3xl font-extrabold tracking-tight">You are offline</h1>
        <p className="max-w-[40ch] text-pretty text-base text-muted-foreground">
          GameJamCrew cannot reach the network right now. Check your connection and try again.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-2">
          <OfflineRetryButton />
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-xl px-2 text-base font-bold text-foreground underline decoration-border underline-offset-4 hover:decoration-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            Go to home page
          </Link>
        </div>
      </div>
    </main>
  )
}
