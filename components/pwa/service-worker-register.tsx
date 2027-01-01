"use client"

import { useEffect } from "react"

const SW_PATH = "/sw.js"

/**
 * PWA-2: registers /sw.js on page load so the offline fallback works for every
 * visitor. Never asks for notification permission: the push subscribe flow in
 * hooks/use-push-notifications.ts keeps doing that on an explicit user action,
 * and reuses this registration (same script, default scope "/").
 * Skipped in development to avoid caching dev assets.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return

    const register = () => {
      navigator.serviceWorker.register(SW_PATH, { scope: "/" }).catch((err) => {
        console.warn("[pwa] service worker registration failed:", err)
      })
    }

    if (document.readyState === "complete") {
      register()
      return
    }
    window.addEventListener("load", register, { once: true })
    return () => window.removeEventListener("load", register)
  }, [])

  return null
}
