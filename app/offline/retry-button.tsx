"use client"

/**
 * PWA-1: reloads the current page. When the connection is back, the browser
 * loads the real page again; while offline, the offline fallback shows again.
 */
export function OfflineRetryButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="inline-flex min-h-11 items-center justify-center rounded-xl border border-teal bg-teal px-6 text-base font-extrabold text-teal-foreground transition-colors hover:opacity-90 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
    >
      Try again
    </button>
  )
}
