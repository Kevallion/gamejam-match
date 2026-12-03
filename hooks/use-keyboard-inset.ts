"use client"

import { useEffect, type RefObject } from "react"

/**
 * Keeps a wizard action bar above the on-screen keyboard (FORM-1).
 * Android Chrome only shrinks the visual viewport when the keyboard opens, so a bar
 * pinned to the layout viewport bottom ends up under the keyboard. This publishes the
 * covered height as --app-kb-inset on <html> (read by .app-wizard-actions) and keeps
 * the focused field above the bar.
 */
export function useKeyboardInset(barRef?: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement
    let frame = 0
    let lastInset = -1

    const keepFocusedFieldVisible = () => {
      const el = document.activeElement
      if (!(el instanceof HTMLElement) || !el.matches("input, textarea")) return
      const bar = barRef?.current
      const barTop = bar ? bar.getBoundingClientRect().top : vv.offsetTop + vv.height
      const visibleBottom = Math.min(vv.offsetTop + vv.height, barTop) - 8
      const r = el.getBoundingClientRect()
      if (r.bottom > visibleBottom || r.top < vv.offsetTop) {
        el.scrollIntoView({ block: "center", behavior: "auto" })
      }
    }

    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
        if (inset !== lastInset) {
          lastInset = inset
          root.style.setProperty("--app-kb-inset", `${inset}px`)
        }
        if (inset > 0) requestAnimationFrame(keepFocusedFieldVisible)
      })
    }

    vv.addEventListener("resize", update)
    vv.addEventListener("scroll", update)
    document.addEventListener("focusin", update)
    update()
    return () => {
      cancelAnimationFrame(frame)
      vv.removeEventListener("resize", update)
      vv.removeEventListener("scroll", update)
      document.removeEventListener("focusin", update)
      root.style.removeProperty("--app-kb-inset")
    }
  }, [barRef])
}
