import { toSafeExternalUrl } from "@/lib/safe-url"

export type JamIcsInput = {
  slug: string
  title: string
  startsAt: string | Date
  endAt?: string | Date | null
  url?: string | null
  description?: string | null
  now?: Date
}

export type JamIcsResult = {
  filename: string
  content: string
}

const DEFAULT_DURATION_MS = 24 * 60 * 60 * 1000
const MAX_LINE_OCTETS = 75

/** Escape text values per RFC 5545 section 3.3.11. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n")
}

/** Format a Date or ISO string as UTC YYYYMMDDTHHMMSSZ. */
export function formatIcsUtc(value: string | Date): string {
  const d = value instanceof Date ? value : new Date(value)
  if (!Number.isFinite(d.getTime())) {
    throw new Error("Invalid calendar date.")
  }
  const pad = (n: number) => String(n).padStart(2, "0")
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  )
}

/** Fold a single content line to <= 75 UTF-8 octets per RFC 5545 section 3.1. */
export function foldIcsLine(line: string): string {
  const clean = line.replace(/[\r\n]/g, "")
  if (Buffer.byteLength(clean, "utf8") <= MAX_LINE_OCTETS) return clean

  const chunks: string[] = []
  let current = ""
  let currentBytes = 0
  let limit = MAX_LINE_OCTETS

  for (const ch of clean) {
    const chBytes = Buffer.byteLength(ch, "utf8")
    if (currentBytes + chBytes > limit && current.length > 0) {
      chunks.push(current)
      current = " " + ch
      currentBytes = 1 + chBytes
      limit = MAX_LINE_OCTETS
    } else {
      current += ch
      currentBytes += chBytes
    }
  }
  if (current.length > 0) chunks.push(current)
  return chunks.join("\r\n")
}

/** Safe Content-Disposition filename (ASCII alnum, hyphen, underscore only). */
export function safeIcsFilename(slug: string): string {
  const cleaned = slug
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
  return `${cleaned || "jam"}.ics`
}

/** Build an RFC 5545 iCalendar document (UTC, CRLF line endings). */
export function buildJamIcs(input: JamIcsInput): JamIcsResult {
  const startDate = input.startsAt instanceof Date ? input.startsAt : new Date(input.startsAt)
  if (!Number.isFinite(startDate.getTime())) {
    throw new Error("Jam start date is required for calendar export.")
  }

  let endDate: Date | null = null
  if (input.endAt != null) {
    const parsedEnd = input.endAt instanceof Date ? input.endAt : new Date(input.endAt)
    if (Number.isFinite(parsedEnd.getTime()) && parsedEnd.getTime() > startDate.getTime()) {
      endDate = parsedEnd
    }
  }
  if (!endDate) {
    endDate = new Date(startDate.getTime() + DEFAULT_DURATION_MS)
  }

  const nowDate = input.now ?? new Date()
  const safeSlug = input.slug.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "jam"
  const safeTitle = input.title.trim() || "Game Jam"
  const safeUrl = input.url ? toSafeExternalUrl(input.url) : null
  const cleanUrl = safeUrl && !/[\r\n]/.test(safeUrl) ? safeUrl : null

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GameJamCrew//Jam Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:jam-${safeSlug}@gamejamcrew.com`,
    `DTSTAMP:${formatIcsUtc(nowDate)}`,
    `DTSTART:${formatIcsUtc(startDate)}`,
    `DTEND:${formatIcsUtc(endDate)}`,
    `SUMMARY:${escapeIcsText(safeTitle)}`,
  ]

  const desc = (input.description ?? "").trim()
  if (desc) {
    lines.push(`DESCRIPTION:${escapeIcsText(desc)}`)
  }
  if (cleanUrl) {
    lines.push(`URL:${cleanUrl}`)
  }

  lines.push("END:VEVENT", "END:VCALENDAR")

  return {
    filename: safeIcsFilename(safeSlug),
    content: lines.map(foldIcsLine).join("\r\n") + "\r\n",
  }
}
