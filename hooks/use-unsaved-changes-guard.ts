"use client"

import { useEffect } from "react"

/**
 * Warn before closing or reloading the tab when `dirty` is true
 * (browser `beforeunload` dialog).
 *
 * Scope is deliberate: this does not block in-app navigations
 * (`Link`, `router.push`, back/forward inside the app). Next.js App Router
 * has no stable `useBlocker` here, and patching history or intercepting
 * every `Link` is fragile (bfcache, auth redirects, intercepted routes).
 * After a successful submit, pass `dirty={false}` (or restore the snapshot
 * to the current values). The guard also turns off when the form returns
 * to its initial snapshot.
 */
export function useUnsavedChangesGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [dirty])
}

export function unsavedChangesSnapshot(value: unknown): string {
  return JSON.stringify(value)
}
