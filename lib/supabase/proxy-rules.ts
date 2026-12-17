/**
 * Pure rules shared by the proxy (proxy.ts + lib/supabase/middleware.ts) and by
 * scripts/test-usage-2.mjs. No imports on purpose: the test script loads this file directly.
 */

/**
 * Authenticated pages that must never be stored by the browser (or bfcache),
 * so their content is not visible via Back after a logout.
 */
export const PRIVATE_NO_STORE_PATHS: RegExp[] = [
  /^\/dashboard(?:\/|$)/,
  /^\/home(?:\/|$)/, // INT-7: signed-in home (served on `/` by a proxy rewrite)
  /^\/teams\/[^/]+\/manage(?:\/|$)/,
  /^\/invitation(?:\/|$)/,
  /^\/sync-jams(?:\/|$)/,
]

export function isPrivateNoStorePath(pathname: string): boolean {
  return PRIVATE_NO_STORE_PATHS.some((pattern) => pattern.test(pathname))
}

/**
 * True for the cookies that carry a Supabase session: `sb-<project-ref>-auth-token`,
 * or its chunks `sb-<project-ref>-auth-token.0`, `.1`, ... (@supabase/ssr splits large sessions).
 * The PKCE `...-auth-token-code-verifier` cookie is not a session and is ignored.
 */
export function isSupabaseAuthCookieName(name: string): boolean {
  return /^sb-.+-auth-token(?:\.\d+)?$/.test(name)
}

/**
 * Anonymous visitors and bots send no session cookie: there is nothing to validate or
 * refresh, so the proxy skips supabase.auth.getUser() (a network call to Supabase).
 */
export function hasSupabaseAuthCookie(cookieNames: Iterable<string>): boolean {
  for (const name of cookieNames) {
    if (isSupabaseAuthCookieName(name)) return true
  }
  return false
}