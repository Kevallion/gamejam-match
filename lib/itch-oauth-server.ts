import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { getPublicSiteUrl } from "@/lib/site-url"
import {
  ITCH_API_PROFILE_GAMES_URL,
  ITCH_API_PROFILE_URL,
  ITCH_OAUTH_REVOKE_URL,
  ITCH_OAUTH_SCOPES,
  ITCH_OAUTH_TOKEN_URL,
  decideCanUnlinkItch,
  logItchOAuthError,
  normalizeItchApiGames,
  type ExistingImportedGameRef,
  type ItchSelectableGame,
  type SafeItchConnection,
} from "@/lib/itch-oauth"
import {
  decryptItchToken,
  encryptItchToken,
  getItchTokenEncryptionKey,
} from "@/lib/itch-token-crypto"
import { validateItchThumbnailUrl } from "@/lib/itch-game-url"

const ITCH_API_TIMEOUT_MS = 8000

export type ItchProfileData = {
  itchUserId: number
  username: string
  displayName: string | null
  profileUrl: string | null
  coverUrl: string | null
}

export function getItchOAuthConfig(): {
  clientId: string
  redirectUri: string
  encryptionKey: Buffer
} {
  const clientId = process.env.ITCH_OAUTH_CLIENT_ID?.trim() ?? ""
  if (!clientId) {
    throw new Error("ITCH_OAUTH_CLIENT_ID is not configured.")
  }
  const encryptionKey = getItchTokenEncryptionKey()
  const redirectUri = getPublicSiteUrl() + "/api/auth/itch/callback"
  return { clientId, redirectUri, encryptionKey }
}

export function isItchOAuthConfigured(): boolean {
  try {
    getItchOAuthConfig()
    return true
  } catch {
    return false
  }
}

export function isMissingItchOAuthTableError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false
  const code = (error.code ?? "").toUpperCase()
  const msg = (error.message ?? "").toLowerCase()
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    ((msg.includes("user_itch_connections") || msg.includes("user_itch_oauth_tokens")) &&
      (msg.includes("does not exist") ||
        msg.includes("could not find") ||
        msg.includes("schema cache")))
  )
}

export async function exchangeItchCodeForToken(params: {
  code: string
  codeVerifier: string
  redirectUri: string
  clientId: string
  fetchFn?: typeof fetch
}): Promise<
  | { ok: true; accessToken: string; scopes: string[] }
  | { ok: false; error: string }
> {
  const fetchFn = params.fetchFn ?? fetch
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: params.code,
    code_verifier: params.codeVerifier,
    redirect_uri: params.redirectUri,
    client_id: params.clientId,
  })

  let response: Response
  try {
    response = await fetchFn(ITCH_OAUTH_TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: body.toString(),
      signal: AbortSignal.timeout(ITCH_API_TIMEOUT_MS),
    })
  } catch {
    return { ok: false, error: "Could not reach itch.io to complete authentication." }
  }

  let data: Record<string, unknown> | null = null
  try {
    data = (await response.json()) as Record<string, unknown>
  } catch {
    return { ok: false, error: "Invalid response from itch.io token endpoint." }
  }

  if (!response.ok || typeof data?.access_token !== "string" || !data.access_token.trim()) {
    const upstreamError = typeof data?.error === "string" ? data.error : "missing_access_token"
    logItchOAuthError({ step: "token_exchange", code: "ITCH_TOKEN_EXCHANGE_FAILED", status: response.status, reason: upstreamError })
    return { ok: false, error: "itch.io authorization code exchange failed (" + upstreamError + ")." }
  }

  const rawScope = typeof data.scope === "string" ? data.scope : ""
  const scopes = rawScope
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean)

  return {
    ok: true,
    accessToken: data.access_token.trim(),
    scopes: scopes.length > 0 ? scopes : [...ITCH_OAUTH_SCOPES],
  }
}

export async function revokeItchAccessToken(params: {
  token: string
  clientId: string
  fetchFn?: typeof fetch
}): Promise<boolean> {
  const fetchFn = params.fetchFn ?? fetch
  try {
    const body = new URLSearchParams({
      token: params.token,
      client_id: params.clientId,
    })
    const res = await fetchFn(ITCH_OAUTH_REVOKE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: body.toString(),
      signal: AbortSignal.timeout(ITCH_API_TIMEOUT_MS),
    })
    return res.ok
  } catch {
    return false
  }
}

function validateItchProfileUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 300) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "https:") return null
    const host = parsed.hostname.toLowerCase()
    if (host === "itch.io" || host.endsWith(".itch.io")) {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

export async function fetchItchProfile(
  accessToken: string,
  fetchFn: typeof fetch = fetch,
): Promise<
  | { ok: true; profile: ItchProfileData }
  | { ok: false; code: "TOKEN_REVOKED" | "UPSTREAM_ERROR"; error: string }
> {
  let response: Response
  try {
    response = await fetchFn(ITCH_API_PROFILE_URL, {
      method: "GET",
      headers: {
        Authorization: "Bearer " + accessToken,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(ITCH_API_TIMEOUT_MS),
    })
  } catch {
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      error: "Could not reach itch.io profile API.",
    }
  }

  if (response.status === 401 || response.status === 403) {
    logItchOAuthError({ step: "profile_fetch", code: "TOKEN_REVOKED", status: response.status })
    return {
      ok: false,
      code: "TOKEN_REVOKED",
      error: "Your itch.io authorization has expired or been revoked. Please reconnect.",
    }
  }

  if (!response.ok) {
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      error: "Could not fetch your itch.io profile right now. (HTTP " + response.status + ")",
    }
  }

  let data: Record<string, unknown> | null = null
  try {
    data = (await response.json()) as Record<string, unknown>
  } catch {
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      error: "Invalid JSON returned by itch.io profile API.",
    }
  }

  const userObj = (data?.user ?? data) as Record<string, unknown> | undefined
  const id = userObj?.id
  const username =
    typeof userObj?.username === "string" ? userObj.username.trim().slice(0, 120) : ""

  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0 || !username) {
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      error: "itch.io profile payload was missing required user fields.",
    }
  }

  const displayName =
    typeof userObj?.display_name === "string" && userObj.display_name.trim()
      ? userObj.display_name.trim().slice(0, 140)
      : null
  const profileUrl = validateItchProfileUrl(userObj?.url)
  const coverCheck = validateItchThumbnailUrl(userObj?.cover_url)
  const coverUrl = coverCheck.ok ? coverCheck.value : null

  return {
    ok: true,
    profile: {
      itchUserId: id,
      username,
      displayName,
      profileUrl,
      coverUrl,
    },
  }
}

export async function fetchItchProfileGames(
  accessToken: string,
  fetchFn: typeof fetch = fetch,
): Promise<
  | { ok: true; rawGames: unknown[] }
  | { ok: false; code: "TOKEN_REVOKED" | "UPSTREAM_ERROR"; error: string }
> {
  let response: Response
  try {
    response = await fetchFn(ITCH_API_PROFILE_GAMES_URL, {
      method: "GET",
      headers: {
        Authorization: "Bearer " + accessToken,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(ITCH_API_TIMEOUT_MS),
    })
  } catch {
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      error: "Could not reach itch.io games API right now.",
    }
  }

  if (response.status === 401 || response.status === 403) {
    return {
      ok: false,
      code: "TOKEN_REVOKED",
      error: "Your itch.io connection was revoked. Please reconnect your itch.io account.",
    }
  }

  if (!response.ok) {
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      error: "itch.io could not return your games list right now.",
    }
  }

  let data: Record<string, unknown> | null = null
  try {
    data = (await response.json()) as Record<string, unknown>
  } catch {
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      error: "Invalid JSON returned by itch.io games API.",
    }
  }

  const rawGames = Array.isArray(data?.games) ? data.games : []
  return { ok: true, rawGames }
}

type ConnectionRow = {
  user_id: string
  itch_user_id: number
  itch_username: string
  itch_display_name: string | null
  itch_profile_url: string | null
  itch_cover_url: string | null
  scopes: string[] | null
  connected_at: string
  last_synced_at: string | null
}

function mapConnectionRow(row: ConnectionRow): SafeItchConnection {
  return {
    userId: row.user_id,
    itchUserId: row.itch_user_id,
    itchUsername: row.itch_username,
    itchDisplayName: row.itch_display_name,
    itchProfileUrl: row.itch_profile_url,
    itchCoverUrl: row.itch_cover_url,
    scopes: Array.isArray(row.scopes) ? row.scopes : [...ITCH_OAUTH_SCOPES],
    connectedAt: row.connected_at,
    lastSyncedAt: row.last_synced_at,
  }
}

export async function getItchConnectionForUser(
  userId: string,
): Promise<SafeItchConnection | null> {
  if (!userId) return null
  const admin = createAdminClient()
  const { data, error } = await admin
    .from("user_itch_connections")
    .select(
      "user_id, itch_user_id, itch_username, itch_display_name, itch_profile_url, itch_cover_url, scopes, connected_at, last_synced_at",
    )
    .eq("user_id", userId)
    .maybeSingle()

  if (error || !data) return null
  return mapConnectionRow(data as ConnectionRow)
}

export async function saveItchConnectionAndToken(params: {
  userId: string
  profile: ItchProfileData
  accessToken: string
  scopes: string[]
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = createAdminClient()
  const encryptedToken = encryptItchToken(params.accessToken)

  const { error: connError } = await admin.from("user_itch_connections").upsert(
    {
      user_id: params.userId,
      itch_user_id: params.profile.itchUserId,
      itch_username: params.profile.username,
      itch_display_name: params.profile.displayName,
      itch_profile_url: params.profile.profileUrl,
      itch_cover_url: params.profile.coverUrl,
      scopes: params.scopes.length > 0 ? params.scopes : [...ITCH_OAUTH_SCOPES],
    },
    { onConflict: "user_id" },
  )

  if (connError) {
    logItchOAuthError({ step: "save_connection", code: "ITCH_SAVE_FAILED", reason: connError.code })
    return { ok: false, error: "Could not save itch.io connection." }
  }

  const { error: tokenError } = await admin
    .from("user_itch_oauth_tokens")
    .upsert(
      {
        user_id: params.userId,
        encrypted_access_token: encryptedToken,
        token_key_version: 1,
      },
      { onConflict: "user_id" },
    )

  if (tokenError) {
    logItchOAuthError({ step: "save_token", code: "ITCH_SAVE_FAILED", reason: tokenError.code })
    return { ok: false, error: "Could not store encrypted itch.io credentials." }
  }

  return { ok: true }
}

export async function getDecryptedItchTokenForUser(
  userId: string,
): Promise<string | null> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from("user_itch_oauth_tokens")
    .select("encrypted_access_token")
    .eq("user_id", userId)
    .maybeSingle()

  if (error || !data?.encrypted_access_token) return null
  return decryptItchToken(data.encrypted_access_token as string)
}

export async function getCanUserUnlinkItch(userId: string): Promise<boolean> {
  try {
    const admin = createAdminClient()
    const { data, error } = await admin.auth.admin.getUserById(userId)
    if (error || !data?.user) return false
    const providers = Array.isArray(data.user.identities)
      ? data.user.identities
          .map((i) => i.provider)
          .filter((p): p is string => typeof p === "string")
      : []
    const decision = decideCanUnlinkItch({
      email: data.user.email,
      emailConfirmedAt: data.user.email_confirmed_at,
      providers,
    })
    return decision.canUnlink
  } catch {
    return false
  }
}

export async function unlinkItchConnectionForUser(userId: string): Promise<
  | { ok: true; revokedUpstream: boolean }
  | {
      ok: false
      code: "NOT_CONNECTED" | "LAST_LOGIN_METHOD" | "UNKNOWN"
      error: string
    }
> {
  const admin = createAdminClient()

  const connection = await getItchConnectionForUser(userId)
  if (!connection) {
    return {
      ok: false,
      code: "NOT_CONNECTED",
      error: "No itch.io account is currently connected.",
    }
  }

  const { data: authData, error: authErr } = await admin.auth.admin.getUserById(userId)
  if (authErr || !authData?.user) {
    return {
      ok: false,
      code: "UNKNOWN",
      error: "Could not verify your account sign-in methods.",
    }
  }

  const providers = Array.isArray(authData.user.identities)
    ? authData.user.identities
        .map((i) => i.provider)
        .filter((p): p is string => typeof p === "string")
    : []
  const unlinkCheck = decideCanUnlinkItch({
    email: authData.user.email,
    emailConfirmedAt: authData.user.email_confirmed_at,
    providers,
  })
  if (!unlinkCheck.canUnlink) {
    return {
      ok: false,
      code: unlinkCheck.code,
      error: unlinkCheck.error,
    }
  }

  let revokedUpstream = false
  try {
    const token = await getDecryptedItchTokenForUser(userId)
    const clientId = process.env.ITCH_OAUTH_CLIENT_ID?.trim()
    if (token && clientId) {
      revokedUpstream = await revokeItchAccessToken({ token, clientId })
    }
  } catch {
    // Still proceed with local deletion even if decryption or upstream revoke fails.
  }

  await admin.from("user_itch_oauth_tokens").delete().eq("user_id", userId)
  const { error: delConnErr } = await admin
    .from("user_itch_connections")
    .delete()
    .eq("user_id", userId)

  if (delConnErr) {
    return {
      ok: false,
      code: "UNKNOWN",
      error: "Could not remove your itch.io connection right now.",
    }
  }

  return { ok: true, revokedUpstream }
}

export async function listSelectableItchGamesForUser(userId: string): Promise<
  | {
      ok: true
      games: ItchSelectableGame[]
      importedCount: number
      maxGames: number
      remainingSlots: number
    }
  | {
      ok: false
      code:
        | "ITCH_NOT_CONNECTED"
        | "ITCH_TOKEN_REVOKED"
        | "ITCH_UPSTREAM_ERROR"
        | "UNKNOWN"
      error: string
    }
> {
  const connection = await getItchConnectionForUser(userId)
  if (!connection) {
    return {
      ok: false,
      code: "ITCH_NOT_CONNECTED",
      error: "Connect your itch.io account to browse and import your games.",
    }
  }

  let accessToken: string | null = null
  try {
    accessToken = await getDecryptedItchTokenForUser(userId)
  } catch {
    return {
      ok: false,
      code: "ITCH_TOKEN_REVOKED",
      error: "Stored itch.io credentials could not be read. Please reconnect itch.io.",
    }
  }

  if (!accessToken) {
    return {
      ok: false,
      code: "ITCH_NOT_CONNECTED",
      error: "Connect your itch.io account to browse and import your games.",
    }
  }

  const fetched = await fetchItchProfileGames(accessToken)
  if (!fetched.ok) {
    return {
      ok: false,
      code:
        fetched.code === "TOKEN_REVOKED"
          ? "ITCH_TOKEN_REVOKED"
          : "ITCH_UPSTREAM_ERROR",
      error: fetched.error,
    }
  }

  const admin = createAdminClient()
  const { data: existingRows, error: existingErr } = await admin
    .from("profile_itch_games")
    .select("id, itch_creator, itch_slug, itch_game_id")
    .eq("user_id", userId)

  const existing: ExistingImportedGameRef[] = existingErr
    ? []
    : ((existingRows ?? []) as ExistingImportedGameRef[])

  const normalized = normalizeItchApiGames(fetched.rawGames, existing)
  return { ok: true, ...normalized }
}

export async function mintSupabaseSessionForUser(params: {
  email: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = createAdminClient()
  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: params.email,
  })

  const tokenHash = linkData?.properties?.hashed_token
  if (linkError || !tokenHash) {
    logItchOAuthError({ step: "generate_link", code: "ITCH_SESSION_FAILED", status: linkError?.status ?? null, reason: linkError?.code ?? "missing_token_hash" })
    return { ok: false, error: "Could not initialize user session." }
  }

  const supabase = await createClient()
  const { error: verifyError } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: "magiclink",
  })

  if (verifyError) {
    logItchOAuthError({ step: "verify_otp", code: "ITCH_SESSION_FAILED", status: verifyError.status ?? null, reason: verifyError.code })
    return { ok: false, error: "Could not verify user session." }
  }

  return { ok: true }
}
