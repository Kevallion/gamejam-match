"use client"

import { useEffect, useRef } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { AppIcon } from "@/components/ui/app-icon"
import { ICON } from "@/lib/icons"

type CookieBannerProps = {
  onAcceptAll: () => void
  onRejectAll: () => void
  onCustomize: () => void
}

/** Same look for the three choices: no option is pushed over another. */
const CHOICE_CLASS = "min-h-11 w-full rounded-xl px-2 text-base sm:px-3 font-semibold sm:w-auto sm:min-w-28"

/**
 * First-visit consent banner. Non-modal, the page stays usable; nothing
 * optional is loaded until a choice is made. z-(--z-banner): above page chrome,
 * below dialogs (z-50) so Customize covers it.
 */
export function CookieBanner({ onAcceptAll, onRejectAll, onCustomize }: CookieBannerProps) {
  const ref = useRef<HTMLElement>(null)

  // DS-21 #04: reserve the banner height so focused controls are never hidden under it.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const root = document.documentElement
    const update = () => {
      const box = el.getBoundingClientRect()
      // Height of the banner itself (used for body padding, not stacked on the dock).
      root.style.setProperty("--consent-h", `${Math.ceil(box.height)}px`)
      // Space from the bottom of the viewport to the top of the banner, including
      // the dock offset when the banner sits above the signed-in hotbar.
      root.style.setProperty("--consent-clearance", `${Math.max(0, Math.ceil(window.innerHeight - box.top))}px`)
    }
    update()
    root.setAttribute("data-consent-open", "")
    const ro = new ResizeObserver(update)
    ro.observe(el)
    window.addEventListener("resize", update)
    return () => {
      ro.disconnect()
      window.removeEventListener("resize", update)
      root.removeAttribute("data-consent-open")
      root.style.removeProperty("--consent-h")
      root.style.removeProperty("--consent-clearance")
    }
  }, [])

  return (
    <section
      ref={ref}
      id="cookie-banner"
      role="region"
      aria-labelledby="cookie-banner-title"
      aria-describedby="cookie-banner-desc"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-(--z-banner) p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 sm:pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="pointer-events-auto mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl border border-border/60 bg-card p-4 shadow-[3px_3px_0_0_var(--neo-shadow)] sm:flex-row sm:items-center sm:gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--peach)_14%,transparent)]">
            <AppIcon icon={ICON.cookies} tone="peach" />
          </span>
          <div className="min-w-0 space-y-1">
            <h2 id="cookie-banner-title" className="text-sm font-semibold text-foreground">
              Cookies and analytics
            </h2>
            <p id="cookie-banner-desc" className="text-xs leading-relaxed text-muted-foreground">
              We&apos;d like to use Google Analytics and Vercel Analytics to see how the site is used.
              They only load if you accept. You can change your choice anytime from{" "}
              <span className="font-medium text-foreground">Cookie settings</span> in the footer.{" "}
              <Link href="/privacy#cookies" className="font-medium text-primary underline-offset-4 hover:underline">
                Privacy policy
              </Link>
            </p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-row sm:shrink-0">
          <Button type="button" variant="outline" className={CHOICE_CLASS} onClick={onRejectAll}>
            Reject all
          </Button>
          <Button type="button" variant="outline" className={CHOICE_CLASS} onClick={onCustomize}>
            Customize
          </Button>
          <Button type="button" variant="outline" className={CHOICE_CLASS} onClick={onAcceptAll}>
            Accept all
          </Button>
        </div>
      </div>
    </section>
  )
}