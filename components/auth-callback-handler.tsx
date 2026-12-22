"use client"

import { Suspense, useEffect, useRef } from "react"
import { usePathname, useSearchParams, useRouter } from "next/navigation"
import { toast } from "sonner"
import { broadcastAuthComplete } from "@/lib/auth-utils"
import { getItchOAuthErrorMessage } from "@/lib/itch-oauth-errors"

function AuthCallbackHandlerInner() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const router = useRouter()
  const handledRef = useRef<string | null>(null)

  useEffect(() => {
    const fromAuth = searchParams.get("from_auth") === "1"
    const itchConnected = searchParams.get("itch_connected") === "1"
    const itchError = searchParams.get("itch_error")
    const isSignupUsernameTaken =
      pathname === "/signup" && itchError?.trim().toUpperCase() === "ITCH_USERNAME_TAKEN"
    const toastableItchError = isSignupUsernameTaken ? null : itchError

    if (!fromAuth && !itchConnected && !toastableItchError) return

    const signature = [
      pathname,
      fromAuth ? "1" : "0",
      itchConnected ? "1" : "0",
      toastableItchError ?? "",
    ].join(":")
    if (handledRef.current === signature) return
    handledRef.current = signature

    if (fromAuth && window.opener) {
      broadcastAuthComplete()
      window.close()
      return
    }

    if (toastableItchError) {
      const mapped = getItchOAuthErrorMessage(toastableItchError)
      toast.error(mapped.title, { description: mapped.description })
    } else if (itchConnected) {
      toast.success(fromAuth ? "Signed in with itch.io" : "itch.io connected", {
        description: fromAuth
          ? "Welcome to GameJamCrew."
          : "Your itch.io account is linked. You can now import your shipped games.",
      })
    }

    const params = new URLSearchParams(searchParams.toString())
    params.delete("from_auth")
    params.delete("itch_connected")
    if (!isSignupUsernameTaken) {
      params.delete("itch_error")
    }
    const newSearch = params.toString()
    const newPath = window.location.pathname + (newSearch ? "?" + newSearch : "") + window.location.hash
    router.replace(newPath, { scroll: false })
  }, [pathname, searchParams, router])

  return null
}

/**
 * Handles OAuth return query parameters (mobile popup completion, itch.io link/error toasts)
 * and strips one-time callback parameters from the URL.
 */
export function AuthCallbackHandler() {
  return (
    <Suspense fallback={null}>
      <AuthCallbackHandlerInner />
    </Suspense>
  )
}
