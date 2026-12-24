import { timingSafeEqual } from "node:crypto"

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8")
  const bufB = Buffer.from(b, "utf8")
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

/**
 * Cron authentication (SEC-5): the caller must send
 * `Authorization: Bearer <CRON_SECRET>`. If the secret is not configured, nothing
 * is authorized. Pure function, testable, constant-time via crypto.timingSafeEqual.
 */
export function isCronRequestAuthorized(
  authorizationHeader: string | null | undefined,
  secret: string | null | undefined,
): boolean {
  const expected = typeof secret === "string" ? secret.trim() : ""
  if (!expected) return false
  const raw = typeof authorizationHeader === "string" ? authorizationHeader.trim() : ""
  const match = raw.match(/^Bearer\s+(.+)$/i)
  const provided = match?.[1]?.trim() ?? ""
  if (!provided) return false
  return safeTimingEqual(provided, expected)
}

/**
 * Strict constant-time check for `Authorization: Bearer <CRON_SECRET>`.
 * Checks UTF-8 byte lengths before timingSafeEqual to avoid RangeError.
 */
export function isValidCronAuthHeader(
  authHeader: string | null,
  secret: string | undefined,
): boolean {
  if (!secret || !authHeader) return false
  return safeTimingEqual(authHeader, `Bearer ${secret}`)
}
