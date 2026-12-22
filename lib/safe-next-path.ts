/**
 * Shared open-redirect guard for post-auth "next" / "returnTo" paths (no Node/Next deps).
 * Accepts only same-origin relative paths starting with a single "/", keeps query strings
 * (e.g. "/api/auth/itch/start?mode=link&next=%2Fdashboard"), and rejects "//host",
 * "/\\host", backslashes, control characters, absolute URLs and overly long values.
 */
export function safeRelativeNextPath(
  raw: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (typeof raw !== "string") return fallback
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 500) return fallback
  if (!trimmed.startsWith("/")) return fallback
  if (
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001f\u007f\s]/.test(trimmed)
  ) {
    return fallback
  }
  try {
    const resolved = new URL(trimmed, "https://gamejamcrew.local")
    if (resolved.origin !== "https://gamejamcrew.local") return fallback
    return resolved.pathname + resolved.search + resolved.hash
  } catch {
    return fallback
  }
}
