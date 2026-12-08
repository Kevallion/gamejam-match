/**
 * Cron authentication (SEC-5): the caller must send
 * `Authorization: Bearer <CRON_SECRET>`. If the secret is not configured, nothing
 * is authorized. Pure function, testable.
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
  if (!provided || provided.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i)
  }
  return diff === 0
}