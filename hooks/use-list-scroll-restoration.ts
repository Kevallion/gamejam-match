"use client"

import { useEffect } from "react"

const STORAGE_PREFIX = "gjc:list-scroll:"

function readY(key: string): number | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + key)
    if (raw == null) return null
    const y = Number(raw)
    return Number.isFinite(y) && y >= 0 ? y : null
  } catch {
    return null
  }
}

function writeY(key: string, y: number) {
  try {
    sessionStorage.setItem(STORAGE_PREFIX + key, String(Math.round(y)))
  } catch {
    // Ignore quota / private-mode failures.
  }
}

/**
 * Restore window scroll after returning to a long card list.
 * Native restoration runs too early: the grid remounts as a short skeleton,
 * and off-screen `content-visibility` items only have an estimated height.
 * The position is saved on the way out (click / pagehide) while the list
 * route is still current — not on unmount, when the URL may already be
 * the detail page and scrollY would be wrong. Re-applying on resize
 * covers layout that settles after the first paint.
 */
export function useListScrollRestoration(listId: string, ready: boolean) {
  useEffect(() => {
    const listPath = window.location.pathname
    const previous = window.history.scrollRestoration
    window.history.scrollRestoration = "manual"
    let ticking = false
    const save = () => {
      if (window.location.pathname !== listPath) return
      writeY(listId, window.scrollY)
    }
    const onScroll = () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(() => {
        ticking = false
        save()
      })
    }
    const onLeave = (event: Event) => {
      if (event.type === "click") {
        const target = event.target
        if (!(target instanceof Element) || !target.closest("a[href]")) return
      }
      save()
    }
    window.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("pagehide", save)
    document.addEventListener("click", onLeave, true)
    return () => {
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("pagehide", save)
      document.removeEventListener("click", onLeave, true)
      save()
      window.history.scrollRestoration = previous
    }
  }, [listId])

  useEffect(() => {
    if (!ready) return
    const y = readY(listId)
    if (y == null || y === 0) return
    const initialPathname = window.location.pathname
    let cancelled = false
    let frame = 0
    let observer: ResizeObserver | null = null
    let timers: number[] = []
    const interactionEvents = ["pointerdown", "mousedown", "wheel", "touchstart", "touchmove", "keydown"] as const
    const listenerOptions: AddEventListenerOptions = { passive: true, capture: true }
    // Restoration is a short one-shot window. Any user interaction, a route
    // change or the end of the window tears everything down so focusin or
    // layout changes can never scroll the page back while browsing.
    const stopRestoring = () => {
      if (cancelled) return
      cancelled = true
      cancelAnimationFrame(frame)
      observer?.disconnect()
      window.removeEventListener("focusin", apply)
      for (const type of interactionEvents) window.removeEventListener(type, stopRestoring, listenerOptions)
      for (const id of timers) window.clearTimeout(id)
      timers = []
    }
    function apply() {
      if (cancelled) return
      if (window.location.pathname !== initialPathname) {
        stopRestoring()
        return
      }
      if (Math.abs(window.scrollY - (y as number)) > 1) {
        window.scrollTo(0, y as number)
      }
    }
    for (const type of interactionEvents) window.addEventListener(type, stopRestoring, listenerOptions)
    apply()
    frame = requestAnimationFrame(() => {
      apply()
      frame = requestAnimationFrame(apply)
    })
    observer = new ResizeObserver(() => apply())
    observer.observe(document.documentElement)
    // Focus restoration on the opened card can scroll it into view after our first apply.
    window.addEventListener("focusin", apply)
    timers = [50, 100, 200, 400, 800, 1200].map((ms) => window.setTimeout(apply, ms))
    timers.push(window.setTimeout(stopRestoring, 1250))
    return stopRestoring
  }, [listId, ready])
}
