import { useEffect, useState } from "react"

/**
 * DS-28: keep a heavy, interaction-only module out of First Load JS.
 * `load` fetches the module once the browser is idle (each caller keeps the result in a
 * module-level variable), and the hook only reports readiness. Once loaded, renders are
 * synchronous: no Suspense fallback, so nothing flashes when a popover or dialog opens.
 */
const pending = new Map<() => Promise<unknown>, Promise<unknown>>()

function loadOnce(load: () => Promise<unknown>): Promise<unknown> {
  let promise = pending.get(load)
  if (!promise) {
    promise = load()
    pending.set(load, promise)
  }
  return promise
}

export function useIdleLoad(load: () => Promise<unknown>, isLoaded: () => boolean): boolean {
  const [ready, setReady] = useState(isLoaded)

  useEffect(() => {
    if (ready) return
    let cancelled = false
    const start = () => {
      void loadOnce(load).then(() => {
        if (!cancelled) setReady(true)
      })
    }
    if (typeof window.requestIdleCallback !== "function") {
      const timer = window.setTimeout(start, 200)
      return () => {
        cancelled = true
        window.clearTimeout(timer)
      }
    }
    const handle = window.requestIdleCallback(start, { timeout: 2000 })
    return () => {
      cancelled = true
      window.cancelIdleCallback(handle)
    }
  }, [ready, load])

  return ready
}
