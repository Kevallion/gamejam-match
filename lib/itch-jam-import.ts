import "server-only"

import { saveExternalJam, type ExternalJamRecord } from "@/lib/external-jams-store"
import { extractItchJamMetadataFromHtml } from "@/lib/itch-jam-html-metadata"
import { isRedirectStatus, parseItchJamUrl } from "@/lib/itch-jam-url"

/**
 * Import one itch.io jam by URL (SEC-5). Not a server action. Callers (the
 * server action importJamByUrl and POST /api/jams/import-by-url) must first
 * check that the user is signed in. The URL is validated strictly (https,
 * itch.io / www.itch.io, /jam/<slug>, no credentials, port, query or fragment)
 * and only the canonical https://itch.io/jam/<slug> is fetched, without
 * following redirects, so this cannot be used as an open proxy.
 */

export type ExternalJamRow = ExternalJamRecord

export type ImportItchJamResult =
  | { success: true; jam: ExternalJamRow }
  | { success: false; error: string; status: 400 | 502 | 500 }

const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
}

export async function importItchJamByUrl(rawUrl: unknown): Promise<ImportItchJamResult> {
  const parsed = parseItchJamUrl(rawUrl)
  if (!parsed.ok) return { success: false, error: parsed.error, status: 400 }
  const { slug, canonical } = parsed

  let html: string
  try {
    const res = await fetch(canonical, {
      headers: BROWSER_HEADERS,
      redirect: "manual",
      cache: "no-store",
    })
    if (isRedirectStatus(res.status)) {
      return { success: false, error: "itch.io redirected this page; redirects are not followed.", status: 502 }
    }
    if (!res.ok) {
      return { success: false, error: `itch.io returned ${res.status} ${res.statusText}`, status: 502 }
    }
    html = await res.text()
  } catch {
    return { success: false, error: "Failed to fetch the itch.io page.", status: 502 }
  }

  const meta = extractItchJamMetadataFromHtml(html)

  try {
    const jam = await saveExternalJam({
      slug,
      title: meta.title || slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      url: canonical,
      thumbnail_url: meta.image || null,
      starts_at: meta.startsAt,
      ends_at: meta.endsAt,
    })
    return { success: true, jam }
  } catch {
    return { success: false, error: "Could not save the jam.", status: 500 }
  }
}
