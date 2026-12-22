"use client"

import { Suspense, useEffect, useRef } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { toast } from "sonner"
import { broadcastAuthComplete } from "@/lib/auth-utils"
import { getItchOAuthErrorMessage } from "@/lib/itch-oauth-errors"

function AuthCallbackHandlerInner() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const handledRef = useRef<string | null>(null)

  useEffect(() => {
    const fromAuth = searchParams.get("from_auth") === "1"
    const itchConnected = searchParams.get("itch_connected") === "1"
    const itchError = searchParams.get("itch_error")

    if (!fromAuth && !itchConnected && !itchError) return

    const signature = [fromAuth ? "1" : "0", itchConnected ? "1" : "0", itchError ?? ""].join(":")
    if (handledRef.current === signature) return
    handledRef.current = signature

    if (fromAuth && window.opener) {
      broadcastAuthComplete()
      window.close()
      return
    }

    if (itchError) {
      const mapped = getItchOAuthErrorMessage(itchError)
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
    params.delete("itch_error")
    const newSearch = params.toString()
    const newPath = window.location.pathname + (newSearch ? "?" + newSearch : "") + window.location.hash
    router.replace(newPath, { scroll: false })
  }, [searchParams, router])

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
