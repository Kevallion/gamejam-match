/** Stored portfolio links may omit the scheme: `example.com` ? `https://example.com`. */
export function normalizePortfolioUrl(url: string | null | undefined): string | null {
  const raw = url?.trim()
  if (!raw) return null
  if (raw.startsWith("http://") || raw.startsWith("https://")) {
    return raw
  }
  return `https://${raw}`
}
