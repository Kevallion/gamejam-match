import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import {
  ITCH_GAME_SUMMARY_MAX_LENGTH,
  ITCH_GAME_TITLE_MAX_LENGTH,
  MAX_ITCH_GAMES_PER_PROFILE,
  parseItchGameUrl,
  validateItchThumbnailUrl,
} from "./itch-game-url"
import { deriveOAuthCookieSigningKey } from "./itch-token-crypto"

/**
 * Pure itch.io OAuth 2.0 (PKCE S256) helpers, signed state cookies,
 * identity resolution rules, lockout guard, and games selection logic.
 * Zero DB or Next.js runtime dependencies — 100% unit-testable in Node.
 */

export const ITCH_OAUTH_AUTHORIZE_URL = "https://itch.io/user/oauth"
export const ITCH_OAUTH_TOKEN_URL = "https://api.itch.io/oauth/token"
export const ITCH_OAUTH_REVOKE_URL = "https://api.itch.io/oauth/revoke"
export const ITCH_API_PROFILE_URL = "https://api.itch.io/profile"
export const ITCH_API_PROFILE_GAMES_URL = "https://api.itch.io/profile/games"

export const ITCH_OAUTH_SCOPES = ["profile:me", "profile:games"] as const
export const ITCH_OAUTH_STATE_COOKIE = "gjc_itch_oauth_state"
export const ITCH_OAUTH_STATE_TTL_SECONDS = 600

export const SYNTHETIC_ITCH_EMAIL_DOMAIN = "itch.gamejamcrew.invalid"

export type ItchOAuthMode = "login" | "link"

export type ItchOAuthStatePayload = {
  state: string
  codeVerifier: string
  mode: ItchOAuthMode
  expectedUserId: string | null
  returnTo: string
  exp: number
  /** login mode only: user explicitly chose "Create a new account anyway". */
  forceNew?: boolean
}

export type PkcePair = {
  codeVerifier: string
  codeChallenge: string
  codeChallengeMethod: "S256"
}

export type SafeItchConnection = {
  userId: string
  itchUserId: number
  itchUsername: string
  itchDisplayName: string | null
  itchProfileUrl: string | null
  itchCoverUrl: string | null
  scopes: string[]
  connectedAt: string
  lastSyncedAt: string | null
}

export type ItchSelectableGame = {
  itchGameId: number
  itchUrl: string
  itchCreator: string
  itchSlug: string
  title: string
  summary: string | null
  thumbnailUrl: string | null
  publishedYear: number | null
  published: boolean
  alreadyImported: boolean
  importedGameId: string | null
}

export function generatePkcePair(): PkcePair {
  // 48 random bytes -> 64 base64url chars (RFC 7636 requires 43..128 chars).
  const codeVerifier = randomBytes(48).toString("base64url")
  const codeChallenge = createHash("sha256")
    .update(codeVerifier, "ascii")
    .digest("base64url")
  return {
    codeVerifier,
    codeChallenge,
    codeChallengeMethod: "S256",
  }
}

export function generateOAuthState(): string {
  return randomBytes(32).toString("base64url")
}

/**
 * Strict open-redirect defense for post-OAuth returnTo / next paths.
 * Accepts ONLY single-leading-slash relative paths (e.g. "/dashboard").
 */
export function sanitizeReturnTo(
  raw: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (typeof raw !== "string") return fallback
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 300) return fallback
  if (!trimmed.startsWith("/")) return fallback
  if (
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("\\") ||
    /[\s\u0000-\u001f\u007f]/.test(trimmed)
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

export function buildItchAuthorizeUrl(params: {
  clientId: string
  redirectUri: string
  state: string
  codeChallenge: string
  scopes?: readonly string[]
}): string {
  const url = new URL(ITCH_OAUTH_AUTHORIZE_URL)
  url.searchParams.set("client_id", params.clientId)
  url.searchParams.set("scope", (params.scopes ?? ITCH_OAUTH_SCOPES).join(" "))
  url.searchParams.set("redirect_uri", params.redirectUri)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("state", params.state)
  url.searchParams.set("code_challenge", params.codeChallenge)
  url.searchParams.set("code_challenge_method", "S256")
  return url.toString()
}

/**
 * Seals OAuth state + PKCE verifier into an HMAC-SHA256 signed cookie value.
 * Format: <payload_b64url>.<sig_b64url>
 */
export function sealOAuthStateCookie(
  payload: ItchOAuthStatePayload,
  masterKey?: Buffer,
): string {
  const signingKey = deriveOAuthCookieSigningKey(masterKey)
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")
  const sig = createHmac("sha256", signingKey)
    .update(payloadB64, "ascii")
    .digest("base64url")
  return payloadB64 + "." + sig
}

/**
 * Verifies HMAC-SHA256 signature (constant-time) and expiration of the OAuth state cookie.
 */
export function unsealOAuthStateCookie(
  cookieValue: string | undefined,
  options?: { nowMs?: number; masterKey?: Buffer },
): ItchOAuthStatePayload | null {
  if (!cookieValue || typeof cookieValue !== "string") return null
  const dotIdx = cookieValue.indexOf(".")
  if (dotIdx <= 0 || dotIdx !== cookieValue.lastIndexOf(".")) return null

  const payloadB64 = cookieValue.slice(0, dotIdx)
  const sigB64 = cookieValue.slice(dotIdx + 1)
  if (!payloadB64 || !sigB64) return null

  let expectedSig: Buffer
  let actualSig: Buffer
  try {
    const signingKey = deriveOAuthCookieSigningKey(options?.masterKey)
    expectedSig = createHmac("sha256", signingKey)
      .update(payloadB64, "ascii")
      .digest()
    actualSig = Buffer.from(sigB64, "base64url")
  } catch {
    return null
  }

  if (expectedSig.length !== actualSig.length) return null
  if (!timingSafeEqual(expectedSig, actualSig)) return null

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8"),
    ) as Partial<ItchOAuthStatePayload>
    if (
      typeof parsed.state !== "string" ||
      !parsed.state ||
      typeof parsed.codeVerifier !== "string" ||
      parsed.codeVerifier.length < 43 ||
      (parsed.mode !== "login" && parsed.mode !== "link") ||
      (parsed.expectedUserId !== null && typeof parsed.expectedUserId !== "string") ||
      typeof parsed.returnTo !== "string" ||
      typeof parsed.exp !== "number" ||
      (parsed.forceNew !== undefined && typeof parsed.forceNew !== "boolean")
    ) {
      return null
    }
    const nowSec = Math.floor((options?.nowMs ?? Date.now()) / 1000)
    if (parsed.exp <= nowSec) return null

    return {
      state: parsed.state,
      codeVerifier: parsed.codeVerifier,
      mode: parsed.mode,
      expectedUserId: parsed.expectedUserId,
      returnTo: sanitizeReturnTo(parsed.returnTo),
      exp: parsed.exp,
      forceNew: parsed.mode === "login" && parsed.forceNew === true,
    }
  } catch {
    return null
  }
}

/**
 * Generates a non-routable RFC 2606 synthetic email for itch-only Supabase Auth users.
 * Never collides with real user emails and prevents unverified-email account takeover.
 */
export function buildSyntheticItchEmail(itchUserId: number): string {
  if (!Number.isSafeInteger(itchUserId) || itchUserId <= 0) {
    throw new Error("Invalid itch.io user ID.")
  }
  return "itch-" + itchUserId + "@" + SYNTHETIC_ITCH_EMAIL_DOMAIN
}

export function isSyntheticItchEmail(email: string | null | undefined): boolean {
  if (!email) return false
  return email.trim().toLowerCase().endsWith("@" + SYNTHETIC_ITCH_EMAIL_DOMAIN)
}

export type IdentityResolutionInput = {
  mode: ItchOAuthMode
  sessionUserId: string | null
  existingConnectionForItchUser: { userId: string } | null
  existingConnectionForSessionUser: { itchUserId: number } | null
  incomingItchUserId: number
}

export type IdentityResolutionDecision =
  | { action: "SIGN_IN_EXISTING"; userId: string }
  | { action: "CREATE_NEW_USER" }
  | { action: "LINK_TO_SESSION"; userId: string }
  | { action: "ALREADY_LINKED_SAME_USER"; userId: string }
  | {
      action: "ERROR"
      code:
        | "AUTH_REQUIRED"
        | "ITCH_ALREADY_LINKED"
        | "ACCOUNT_ALREADY_HAS_DIFFERENT_ITCH"
        | "USE_LINK_MODE"
      error: string
    }

/**
 * Pure identity resolution & anti-account-takeover state machine for itch.io OAuth callback.
 */
export function decideItchOAuthIdentityResolution(
  input: IdentityResolutionInput,
): IdentityResolutionDecision {
  const {
    mode,
    sessionUserId,
    existingConnectionForItchUser,
    existingConnectionForSessionUser,
    incomingItchUserId,
  } = input

  // ITCH-SEC-FIX-1: never link implicitly. A login flow completed while a session is
  // active is rejected; linking requires an explicit mode=link flow bound to that session.
  if (mode === "login" && sessionUserId) {
    return {
      action: "ERROR",
      code: "USE_LINK_MODE",
      error: "You are already signed in. Use \"Link itch.io\" from your profile to connect your itch.io account.",
    }
  }

  if (mode === "link") {
    if (!sessionUserId) {
      return {
        action: "ERROR",
        code: "AUTH_REQUIRED",
        error: "Please sign in to GameJamCrew before linking your itch.io account.",
      }
    }

    if (
      existingConnectionForItchUser &&
      existingConnectionForItchUser.userId !== sessionUserId
    ) {
      return {
        action: "ERROR",
        code: "ITCH_ALREADY_LINKED",
        error: "This itch.io account is already linked to another GameJamCrew account.",
      }
    }

    if (
      existingConnectionForSessionUser &&
      existingConnectionForSessionUser.itchUserId !== incomingItchUserId
    ) {
      return {
        action: "ERROR",
        code: "ACCOUNT_ALREADY_HAS_DIFFERENT_ITCH",
        error:
          "Your GameJamCrew account is already linked to another itch.io account. Unlink it first.",
      }
    }

    if (
      existingConnectionForItchUser &&
      existingConnectionForItchUser.userId === sessionUserId
    ) {
      return { action: "ALREADY_LINKED_SAME_USER", userId: sessionUserId }
    }

    return { action: "LINK_TO_SESSION", userId: sessionUserId }
  }

  if (existingConnectionForItchUser) {
    return {
      action: "SIGN_IN_EXISTING",
      userId: existingConnectionForItchUser.userId,
    }
  }

  return { action: "CREATE_NEW_USER" }
}

/**
 * Prevents locking out an itch-only user who has no real email or OAuth provider
 * (Discord/Google) attached to their Supabase account.
 */
export function decideCanUnlinkItch(input: {
  email: string | null | undefined
  emailConfirmedAt: string | null | undefined
  providers: string[]
}): { canUnlink: true } | { canUnlink: false; code: "LAST_LOGIN_METHOD"; error: string } {
  const normalizedProviders = input.providers.map((p) => p.toLowerCase())
  const hasOtherOAuthProvider = normalizedProviders.some(
    (p) => p === "discord" || p === "google" || p === "github",
  )
  const hasRealVerifiedEmail =
    Boolean(input.email) &&
    !isSyntheticItchEmail(input.email) &&
    Boolean(input.emailConfirmedAt)

  if (hasOtherOAuthProvider || hasRealVerifiedEmail) {
    return { canUnlink: true }
  }

  return {
    canUnlink: false,
    code: "LAST_LOGIN_METHOD",
    error:
      "You cannot unlink itch.io because it is your only sign-in method. Add an email address or link Discord/Google first.",
  }
}

function cleanText(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== "string") return null
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  return cleaned ? cleaned.slice(0, maxLen) : null
}

function parsePublishedYear(raw: unknown): number | null {
  if (typeof raw !== "string" || !raw.trim()) return null
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return null
  const year = date.getUTCFullYear()
  if (year < 1990 || year > 2100) return null
  return year
}

export type ExistingImportedGameRef = {
  id: string
  itch_creator: string
  itch_slug: string
  itch_game_id: number | null
}

/**
 * Normalizes raw https://api.itch.io/profile/games response through our strict
 * SSRF-safe URL/thumbnail validators and annotates each game with alreadyImported.
 */
export function normalizeItchApiGames(
  rawGames: unknown,
  existingImported: ExistingImportedGameRef[],
): {
  games: ItchSelectableGame[]
  importedCount: number
  maxGames: number
  remainingSlots: number
} {
  const byGameId = new Map<number, string>()
  const byCreatorSlug = new Map<string, string>()

  for (const row of existingImported) {
    if (typeof row.itch_game_id === "number" && row.itch_game_id > 0) {
      byGameId.set(row.itch_game_id, row.id)
    }
    byCreatorSlug.set((row.itch_creator + "/" + row.itch_slug).toLowerCase(), row.id)
  }

  const list = Array.isArray(rawGames) ? rawGames : []
  const games: ItchSelectableGame[] = []
  const seenIds = new Set<number>()

  for (const item of list) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue
    const obj = item as Record<string, unknown>

    const id = obj.id
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) continue
    if (seenIds.has(id)) continue

    const parsedUrl = parseItchGameUrl(obj.url)
    if (!parsedUrl.ok) continue

    const title = cleanText(obj.title, ITCH_GAME_TITLE_MAX_LENGTH)
    if (!title) continue

    const summary = cleanText(obj.short_text, ITCH_GAME_SUMMARY_MAX_LENGTH)
    const thumbRaw =
      typeof obj.cover_url === "string"
        ? obj.cover_url
        : typeof obj.still_cover_url === "string"
          ? obj.still_cover_url
          : null
    const thumbCheck = validateItchThumbnailUrl(thumbRaw)
    const thumbnailUrl = thumbCheck.ok ? thumbCheck.value : null

    const publishedYear =
      parsePublishedYear(obj.published_at) ?? parsePublishedYear(obj.created_at)
    const published = Boolean(obj.published)

    const importedGameId =
      byGameId.get(id) ??
      byCreatorSlug.get(parsedUrl.creator + "/" + parsedUrl.slug) ??
      null

    seenIds.add(id)
    games.push({
      itchGameId: id,
      itchUrl: parsedUrl.canonical,
      itchCreator: parsedUrl.creator,
      itchSlug: parsedUrl.slug,
      title,
      summary,
      thumbnailUrl,
      publishedYear,
      published,
      alreadyImported: importedGameId !== null,
      importedGameId,
    })
  }

  const importedCount = existingImported.length
  const remainingSlots = Math.max(0, MAX_ITCH_GAMES_PER_PROFILE - importedCount)

  return {
    games,
    importedCount,
    maxGames: MAX_ITCH_GAMES_PER_PROFILE,
    remainingSlots,
  }
}

export type SelectGamesForImportResult =
  | {
      ok: true
      gamesToInsert: ItchSelectableGame[]
      skippedAlreadyImported: number[]
    }
  | {
      ok: false
      code: "INVALID_SELECTION" | "LIMIT_REACHED"
      error: string
    }

/**
 * Pure anti-spoofing + cap enforcement for selective OAuth game import.
 * Only games present in the user's own itch.io games list can be imported.
 */
export function selectGamesForImport(params: {
  requestedItchGameIds: number[]
  availableGames: ItchSelectableGame[]
  existingCount: number
  maxGames?: number
}): SelectGamesForImportResult {
  const maxGames = params.maxGames ?? MAX_ITCH_GAMES_PER_PROFILE
  const uniqueIds = Array.from(new Set(params.requestedItchGameIds))

  if (uniqueIds.length === 0) {
    return {
      ok: false,
      code: "INVALID_SELECTION",
      error: "Select at least one itch.io game to import.",
    }
  }

  const availableById = new Map<number, ItchSelectableGame>()
  for (const game of params.availableGames) {
    availableById.set(game.itchGameId, game)
  }

  const gamesToInsert: ItchSelectableGame[] = []
  const skippedAlreadyImported: number[] = []

  for (const id of uniqueIds) {
    if (!Number.isSafeInteger(id) || id <= 0) {
      return {
        ok: false,
        code: "INVALID_SELECTION",
        error: "Selection contains an invalid itch.io game ID.",
      }
    }
    const found = availableById.get(id)
    if (!found) {
      return {
        ok: false,
        code: "INVALID_SELECTION",
        error: "One or more selected games do not belong to your connected itch.io account.",
      }
    }
    if (found.alreadyImported) {
      skippedAlreadyImported.push(id)
    } else {
      gamesToInsert.push(found)
    }
  }

  if (params.existingCount + gamesToInsert.length > maxGames) {
    const remaining = Math.max(0, maxGames - params.existingCount)
    return {
      ok: false,
      code: "LIMIT_REACHED",
      error:
        "You can showcase up to " +
        maxGames +
        " shipped games (" +
        remaining +
        " slot(s) remaining).",
    }
  }

  return {
    ok: true,
    gamesToInsert,
    skippedAlreadyImported,
  }
}

/**
 * Completes a brand-new itch.io sign-up. If persisting the connection fails (or throws),
 * the freshly created Supabase Auth user is deleted (best-effort) so no orphaned account
 * blocks future sign-ups for this itch.io user. Never logs secrets.
 */
export async function finalizeNewItchUserOrRollback(params: {
  userId: string
  save: () => Promise<{ ok: boolean }>
  deleteUser: (userId: string) => Promise<unknown>
}): Promise<{ ok: true } | { ok: false; rolledBack: boolean }> {
  let saved = false
  try {
    saved = (await params.save()).ok
  } catch {
    saved = false
  }
  if (saved) return { ok: true }

  let rolledBack = false
  try {
    const res = await params.deleteUser(params.userId)
    const err =
      res && typeof res === "object" && "error" in res
        ? (res as { error?: unknown }).error
        : null
    rolledBack = !err
  } catch {
    rolledBack = false
  }
  if (!rolledBack) {
    console.error("[itch-oauth] Rollback of newly created auth user failed.")
  }
  return { ok: false, rolledBack }
}

const LONG_SECRET_LIKE_RE = /[A-Za-z0-9_\-+/=.]{24,}/g
const EMAIL_RE = /[^\s@"']+@[^\s@"']+/g

/**
 * Reduces an error reason to a short, secret-free diagnostic string for logs:
 * long token-like runs and email addresses are redacted, length is capped.
 */
export function sanitizeItchLogReason(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null
  let text: string
  if (typeof raw === "string") text = raw
  else if (raw instanceof Error) text = raw.message
  else if (typeof raw === "number" || typeof raw === "boolean") text = String(raw)
  else return null
  const cleaned = text
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(EMAIL_RE, "[email]")
    .replace(LONG_SECRET_LIKE_RE, "[redacted]")
    .trim()
  return cleaned ? cleaned.slice(0, 160) : null
}

export type ItchOAuthLogEntry = {
  step: string
  code: string
  status?: number | null
  reason?: unknown
}

/** Structured, secret-free error log for the itch.io OAuth flow (visible in Vercel logs). */
export function buildItchOAuthLogPayload(entry: ItchOAuthLogEntry) {
  return {
    step: entry.step,
    code: entry.code,
    status: typeof entry.status === "number" ? entry.status : null,
    reason: sanitizeItchLogReason(entry.reason),
  }
}

export function logItchOAuthError(entry: ItchOAuthLogEntry): void {
  console.error("[itch-oauth]", buildItchOAuthLogPayload(entry))
}

/** Where an anonymous itch.io sign-in lands when its username is already taken. */
export const ITCH_USERNAME_TAKEN_PATH = "/signup"

/** Parses the optional force_new query flag; only honoured in login mode. */
export function parseForceNewFlag(raw: string | null | undefined, mode: ItchOAuthMode): boolean {
  if (mode !== "login" || typeof raw !== "string") return false
  const v = raw.trim().toLowerCase()
  return v === "1" || v === "true"
}

/**
 * Mirrors public.handle_new_user(): btrim(full_name), left(…, 20), btrim again;
 * null when under 3 chars (the trigger then assigns "Jammer_XXXXXX").
 * profiles_username_key is an exact (case-sensitive) UNIQUE (username).
 */
export function deriveHandleNewUserUsername(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null
  const first = raw.trim()
  if (!first) return null
  const clamped = Array.from(first).slice(0, 20).join("").trim()
  if (Array.from(clamped).length < 3) return null
  return clamped
}

export type NewItchAccountPlan =
  | { action: "REJECT_USERNAME_TAKEN" }
  | { action: "CREATE"; fullName: string | null }

export function decideNewItchAccountPlan(input: {
  candidateUsername: string | null
  usernameTaken: boolean
  forceNew: boolean
}): NewItchAccountPlan {
  if (input.forceNew) return { action: "CREATE", fullName: null }
  if (input.candidateUsername && input.usernameTaken) {
    return { action: "REJECT_USERNAME_TAKEN" }
  }
  return { action: "CREATE", fullName: input.candidateUsername }
}

/**
 * Creates the auth user with the candidate username; if that fails (e.g. a race on
 * profiles_username_key makes GoTrue return 500), retries ONCE without a name so
 * handle_new_user() assigns a unique "Jammer_XXXXXX" username.
 */
export async function createItchUserWithFallback<T extends { error: unknown }>(params: {
  fullName: string | null
  create: (fullName: string | null) => Promise<T>
}): Promise<T & { usedFallback: boolean }> {
  const first = await params.create(params.fullName)
  if (!first.error || params.fullName === null) {
    return Object.assign(first, { usedFallback: false })
  }
  logItchOAuthError({ step: "create_user_retry", code: "ITCH_USERNAME_RACE", status: 409, reason: "retry_without_username" })
  const second = await params.create(null)
  return Object.assign(second, { usedFallback: true })
}
