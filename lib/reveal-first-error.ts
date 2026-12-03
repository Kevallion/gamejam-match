import { scrollBehavior } from "@/lib/motion"

/**
 * Scrolls the first invalid field of a form into view and focuses it (FORM-1).
 * Fields mark themselves with aria-invalid="true"; group errors without a single
 * control (e.g. roles) carry data-wizard-error. Runs after React has painted the errors.
 */
export function revealFirstError(root: HTMLElement | null) {
  if (!root || typeof window === "undefined") return
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const target =
        root.querySelector<HTMLElement>('[aria-invalid="true"]') ??
        root.querySelector<HTMLElement>("[data-wizard-error]")
      if (!target) return
      target.scrollIntoView({ block: "center", behavior: scrollBehavior() })
      if (target.matches("input, textarea, button, select, [tabindex]")) {
        target.focus({ preventScroll: true })
      }
    })
  })
}

/** True on touch-first devices, where focusing a field opens the on-screen keyboard. */
export function isCoarsePointer() {
  return typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches
}
