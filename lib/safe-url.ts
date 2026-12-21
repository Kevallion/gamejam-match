/**
 * Returns a normalised absolute http(s) URL for a user-supplied external link, or null.
 * Anything else (javascript:, data:, vbscript:, file:, blob:, protocol-relative //host,
 * relative paths, unparsable input) is rejected so it never reaches an <a href>.
 */
export function toSafeExternalUrl(raw: string | null | undefined): string | null {
  const value = typeof raw === "string" ? raw.trim() : ""
  if (!value) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null
  return url.toString()
}
