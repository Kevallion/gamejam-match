"use client"

import { useEffect, useState } from "react"

/** True below 901 px (mobile layout of the v4 shell). False on the server and on first paint. */
export function useIsMobileLayout() {
  const [mobile, setMobile] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 900px)")
    const update = () => setMobile(mq.matches)
    update()
    mq.addEventListener("change", update)
    return () => mq.removeEventListener("change", update)
  }, [])
  return mobile
}

/**
 * INT-2: client-side paging for a list that is already loaded.
 * Page sizes follow the v4 mockup: `desktop` per page from 901 px, `mobile` below.
 * The page is clamped when the list shrinks (filters).
 */
export function usePaged<T>(items: readonly T[], desktop: number, mobile: number, resetKey?: unknown) {
  const isMobile = useIsMobileLayout()
  const size = isMobile ? mobile : desktop
  const [page, setPage] = useState(1)
  const [pageReset, setPageReset] = useState({ resetKey, size })
  if (pageReset.resetKey !== resetKey || pageReset.size !== size) {
    setPageReset({ resetKey, size })
    setPage(1)
  }
  const pageCount = Math.max(1, Math.ceil(items.length / size))
  const current = Math.min(page, pageCount)
  const start = (current - 1) * size
  return { page: current, pageCount, setPage, slice: items.slice(start, start + size), size }
}
