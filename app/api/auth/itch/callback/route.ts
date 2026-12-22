import { timingSafeEqual } from "node:crypto"
import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { getPublicSiteUrl } from "@/lib/site-url"
import {
  ITCH_OAUTH_STATE_COOKIE,
  buildSyntheticItchEmail,
  decideItchOAuthIdentityResolution,
  finalizeNewItchUserOrRollback,
  sanitizeReturnTo,
  unsealOAuthStateCookie,
} from "@/lib/itch-oauth"
import {
  exchangeItchCodeForToken,
  fetchItchProfile,
  getItchOAuthConfig,
  isMissingItchOAuthTableError,
  mintSupabaseSessionForUser,
  revokeItchAccessToken,
  saveItchConnectionAndToken,
} from "@/lib/itch-oauth-server"

function statesMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8")
  const bufB = Buffer.from(b, "utf8")
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

function clearStateCookie(response: NextResponse) {
  response.cookies.set(ITCH_OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/itch",
    maxAge: 0,
  })
  response.headers.set("Cache-Control", "no-store")
  return response
}

function redirectError(baseUrl: string, returnTo: string, code: string) {
  const target = new URL(sanitizeReturnTo(returnTo, "/dashboard"), baseUrl)
  target.searchParams.set("itch_error", code)
  return clearStateCookie(NextResponse.redirect(target.toString()))
}

export async function GET(request: Request) {
  const reqUrl = new URL(request.url)
  const baseUrl = getPublicSiteUrl()

  let config: ReturnType<typeof getItchOAuthConfig>
  try {
    config = getItchOAuthConfig()
  } catch {
    return redirectError(baseUrl, "/dashboard", "ITCH_NOT_CONFIGURED")
  }

  const cookieStore = await cookies()
  const rawCookie = cookieStore.get(ITCH_OAUTH_STATE_COOKIE)?.value
  const statePayload = unsealOAuthStateCookie(rawCookie, {
    masterKey: config.encryptionKey,
  })

  const returnTo = statePayload?.returnTo ?? "/dashboard"

  const oauthError = reqUrl.searchParams.get("error")
  if (oauthError) {
    const code =
      oauthError === "access_denied" ? "ITCH_ACCESS_DENIED" : "ITCH_OAUTH_ERROR"
    return redirectError(baseUrl, returnTo, code)
  }

  const code = reqUrl.searchParams.get("code")?.trim() ?? ""
  const incomingState = reqUrl.searchParams.get("state")?.trim() ?? ""

  if (!statePayload || !code || !incomingState || !statesMatch(statePayload.state, incomingState)) {
    return redirectError(baseUrl, returnTo, "ITCH_INVALID_STATE")
  }

  const supabase = await createClient()
  const {
    data: { user: sessionUser },
  } = await supabase.auth.getUser()

  // Enforce session binding for link mode so a cookie cannot be replayed into another account.
  if (
    statePayload.mode === "link" &&
    (!sessionUser || sessionUser.id !== statePayload.expectedUserId)
  ) {
    return redirectError(baseUrl, "/signup", "AUTH_REQUIRED")
  }

  const tokenExchange = await exchangeItchCodeForToken({
    code,
    codeVerifier: statePayload.codeVerifier,
    redirectUri: config.redirectUri,
    clientId: config.clientId,
  })
  if (!tokenExchange.ok) {
    return redirectError(baseUrl, returnTo, "ITCH_TOKEN_EXCHANGE_FAILED")
  }

  const profileFetch = await fetchItchProfile(tokenExchange.accessToken)
  if (!profileFetch.ok) {
    await revokeItchAccessToken({
      token: tokenExchange.accessToken,
      clientId: config.clientId,
    })
    return redirectError(baseUrl, returnTo, "ITCH_PROFILE_FETCH_FAILED")
  }

  const itchProfile = profileFetch.profile
  const admin = createAdminClient()

  // Lookup existing connections for both itch_user_id and current sessionUser.
  const { data: connByItch, error: connByItchErr } = await admin
    .from("user_itch_connections")
    .select("user_id")
    .eq("itch_user_id", itchProfile.itchUserId)
    .maybeSingle()

  if (connByItchErr) {
    await revokeItchAccessToken({
      token: tokenExchange.accessToken,
      clientId: config.clientId,
    })
    const errCode = isMissingItchOAuthTableError(connByItchErr)
      ? "MIGRATION_PENDING"
      : "ITCH_INTERNAL_ERROR"
    return redirectError(baseUrl, returnTo, errCode)
  }

  let connBySession: { itch_user_id: number } | null = null
  if (sessionUser) {
    const { data: sessionConn } = await admin
      .from("user_itch_connections")
      .select("itch_user_id")
      .eq("user_id", sessionUser.id)
      .maybeSingle()
    connBySession = (sessionConn as { itch_user_id: number } | null) ?? null
  }

  const resolution = decideItchOAuthIdentityResolution({
    mode: statePayload.mode,
    sessionUserId: sessionUser?.id ?? null,
    existingConnectionForItchUser: connByItch
      ? { userId: connByItch.user_id as string }
      : null,
    existingConnectionForSessionUser: connBySession
      ? { itchUserId: connBySession.itch_user_id }
      : null,
    incomingItchUserId: itchProfile.itchUserId,
  })

  if (resolution.action === "ERROR") {
    await revokeItchAccessToken({
      token: tokenExchange.accessToken,
      clientId: config.clientId,
    })
    return redirectError(baseUrl, returnTo, resolution.code)
  }

  // Case A: Link or re-sync for an already signed-in user.
  if (
    resolution.action === "LINK_TO_SESSION" ||
    resolution.action === "ALREADY_LINKED_SAME_USER"
  ) {
    const saved = await saveItchConnectionAndToken({
      userId: resolution.userId,
      profile: itchProfile,
      accessToken: tokenExchange.accessToken,
      scopes: tokenExchange.scopes,
    })
    if (!saved.ok) {
      return redirectError(baseUrl, returnTo, "ITCH_SAVE_FAILED")
    }
    const target = new URL(returnTo, baseUrl)
    target.searchParams.set("itch_connected", "1")
    return clearStateCookie(NextResponse.redirect(target.toString()))
  }

  // Case B: Sign in an existing GameJamCrew user linked to this itch_user_id.
  if (resolution.action === "SIGN_IN_EXISTING") {
    const { data: existingAuthUser, error: userErr } = await admin.auth.admin.getUserById(
      resolution.userId,
    )
    const loginEmail = existingAuthUser?.user?.email
    if (userErr || !loginEmail) {
      return redirectError(baseUrl, returnTo, "ITCH_SESSION_FAILED")
    }

    const saved = await saveItchConnectionAndToken({
      userId: resolution.userId,
      profile: itchProfile,
      accessToken: tokenExchange.accessToken,
      scopes: tokenExchange.scopes,
    })
    if (!saved.ok) {
      return redirectError(baseUrl, returnTo, "ITCH_SAVE_FAILED")
    }

    const sessionRes = await mintSupabaseSessionForUser({ email: loginEmail })
    if (!sessionRes.ok) {
      return redirectError(baseUrl, returnTo, "ITCH_SESSION_FAILED")
    }

    const target = new URL(returnTo, baseUrl)
    target.searchParams.set("from_auth", "1")
    target.searchParams.set("itch_connected", "1")
    return clearStateCookie(NextResponse.redirect(target.toString()))
  }

  // Case C: Create a brand-new GameJamCrew user via itch.io (non-routable synthetic email).
  const syntheticEmail = buildSyntheticItchEmail(itchProfile.itchUserId)
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: syntheticEmail,
    email_confirm: true,
    user_metadata: {
      full_name: itchProfile.displayName ?? itchProfile.username,
      user_name: itchProfile.username,
      avatar_url: itchProfile.coverUrl,
      auth_provider: "itch",
      itch_user_id: itchProfile.itchUserId,
    },
  })

  if (createErr || !created?.user?.id) {
    await revokeItchAccessToken({
      token: tokenExchange.accessToken,
      clientId: config.clientId,
    })
    return redirectError(baseUrl, "/signup", "ITCH_ACCOUNT_CREATE_FAILED")
  }

  const newUserId = created.user.id
  const finalized = await finalizeNewItchUserOrRollback({
    userId: newUserId,
    save: () =>
      saveItchConnectionAndToken({
        userId: newUserId,
        profile: itchProfile,
        accessToken: tokenExchange.accessToken,
        scopes: tokenExchange.scopes,
      }),
    deleteUser: (id) => admin.auth.admin.deleteUser(id),
  })
  if (!finalized.ok) {
    await revokeItchAccessToken({
      token: tokenExchange.accessToken,
      clientId: config.clientId,
    })
    return redirectError(baseUrl, "/signup", "ITCH_SAVE_FAILED")
  }

  const sessionRes = await mintSupabaseSessionForUser({ email: syntheticEmail })
  if (!sessionRes.ok) {
    return redirectError(baseUrl, "/signup", "ITCH_SESSION_FAILED")
  }

  const target = new URL(returnTo, baseUrl)
  target.searchParams.set("from_auth", "1")
  target.searchParams.set("itch_connected", "1")
  return clearStateCookie(NextResponse.redirect(target.toString()))
}
