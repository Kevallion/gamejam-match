/**
 * Motion helpers (DS-24). The global CSS rule for prefers-reduced-motion cannot reach
 * JavaScript-driven smooth scrolling, so every programmatic scroll goes through scrollBehavior().
 */
export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? "auto" : "smooth"
}