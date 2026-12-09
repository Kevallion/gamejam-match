/**
 * Input hygiene for the public find-members server actions (U2-3). Server actions are
 * callable by anyone with arbitrary arguments, so filters are coerced to short strings and
 * the page window is bounded. No imports on purpose: scripts/test-u2-3.mjs loads this file.
 */

export const FIND_MEMBERS_MAX_LIMIT = 48
export const FIND_MEMBERS_DEFAULT_LIMIT = 24
export const FIND_MEMBERS_MAX_OFFSET = 5000
const MAX_FILTER_LENGTH = 100

const STRING_KEYS = [
  "searchQuery",
  "role",
  "engine",
  "experience",
  "language",
  "programmingLanguage",
  "jamId",
] as const

function cleanString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  return value.slice(0, MAX_FILTER_LENGTH)
}

function cleanInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(value)))
}

/** Keeps only the known filter keys; strings capped; offset and limit clamped. */
export function sanitizeMembersFilters(input: unknown): {
  searchQuery?: string
  role?: string
  engine?: string
  experience?: string
  language?: string
  programmingLanguage?: string
  jamId?: string
  offset: number
  limit: number
} {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>
  const out: Record<string, string | number> = {}
  for (const key of STRING_KEYS) {
    const value = cleanString(raw[key])
    if (value !== undefined) out[key] = value
  }
  out.offset = cleanInt(raw.offset, 0, 0, FIND_MEMBERS_MAX_OFFSET)
  out.limit = cleanInt(raw.limit, FIND_MEMBERS_DEFAULT_LIMIT, 1, FIND_MEMBERS_MAX_LIMIT)
  return out as ReturnType<typeof sanitizeMembersFilters>
}