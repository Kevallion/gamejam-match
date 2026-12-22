import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { getPublicSiteUrl } from "@/lib/site-url"
import {
  ITCH_OAUTH_STATE_COOKIE,
  ITCH_OAUTH_STATE_TTL_SECONDS,
  buildItchAuthorizeUrl,
  generateOAuthState,
  generatePkcePair,
  parseForceNewFlag,
  sanitizeReturnTo,
  sealOAuthStateCookie,
  type ItchOAuthMode,
} from "@/lib/itch-oauth"
import { getItchOAuthConfig } from "@/lib/itch-oauth-server"

function redirectWithItchError(baseUrl: string, returnTo: string, code: string) {
  const target = new URL(returnTo, baseUrl)
  target.searchParams.set("itch_error", code)
  return NextResponse.redirect(target.toString())
}

export async function GET(request: Request) {
  const reqUrl = new URL(request.url)
  const rawMode = reqUrl.searchParams.get("mode")
  const mode: ItchOAuthMode = rawMode === "link" ? "link" : "login"
  const returnTo = sanitizeReturnTo(
    reqUrl.searchParams.get("next") ?? reqUrl.searchParams.get("returnTo"),
    "/dashboard",
  )
  const forceNew = parseForceNewFlag(reqUrl.searchParams.get("force_new"), mode)
  const baseUrl = getPublicSiteUrl()

  let config: ReturnType<typeof getItchOAuthConfig>
  try {
    config = getItchOAuthConfig()
  } catch {
    return redirectWithItchError(baseUrl, returnTo, "ITCH_NOT_CONFIGURED")
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (mode === "link" && !user) {
    return redirectWithItchError(baseUrl, "/signup", "AUTH_REQUIRED")
  }

  const state = generateOAuthState()
  const pkce = generatePkcePair()
  const exp = Math.floor(Date.now() / 1000) + ITCH_OAUTH_STATE_TTL_SECONDS

  const sealedCookie = sealOAuthStateCookie(
    {
      state,
      codeVerifier: pkce.codeVerifier,
      mode,
      expectedUserId: user?.id ?? null,
      returnTo,
      exp,
      forceNew,
    },
    config.encryptionKey,
  )

  const authorizeUrl = buildItchAuthorizeUrl({
    clientId: config.clientId,
    redirectUri: config.redirectUri,
    state,
    codeChallenge: pkce.codeChallenge,
  })

  const response = NextResponse.redirect(authorizeUrl)
  response.cookies.set(ITCH_OAUTH_STATE_COOKIE, sealedCookie, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/itch",
    maxAge: ITCH_OAUTH_STATE_TTL_SECONDS,
  })
  response.headers.set("Cache-Control", "no-store")
  return response
}
