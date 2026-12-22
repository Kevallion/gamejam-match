import { createClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"
import { safeRelativeNextPath } from "@/lib/safe-next-path"
import { extractProviderAvatarFromAuthUser } from "@/lib/profile-provider-avatar"
import { shouldSyncProviderAvatarOnLogin } from "@/lib/avatar-gallery"

const AUTH_FAILED_REASON = "auth_failed"

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get("code")
  // Hardened: rejects "/\\evil.com", backslashes and control chars; keeps relative query strings.
  const safeNext = safeRelativeNextPath(searchParams.get("next"), "/dashboard")
  const origin = request.headers.get("origin") ?? request.url.split("/auth/callback")[0]
  const errorUrl = `${origin}/auth/auth-code-error`

  // Si Discord ou OAuth a renvoyé une erreur, ne pas tenter d'authentifier
  const oauthError = searchParams.get("error")
  const oauthDesc = searchParams.get("error_description")
  if (oauthError || oauthDesc) {
    const reason = encodeURIComponent(
      `${oauthError || "oauth_error"}: ${oauthDesc || "Unknown"}`
    )
    return NextResponse.redirect(`${errorUrl}?reason=${reason}`)
  }

  if (!code) {
    return NextResponse.redirect(`${errorUrl}?reason=${encodeURIComponent("no_code")}`)
  }

  try {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)

    if (error) {
      console.error("Auth callback error:", error)
      const reason = encodeURIComponent(error.message)
      return NextResponse.redirect(`${errorUrl}?reason=${reason}`)
    }

    // Sync avatar from provider (Discord/Google) only when the profile has no
    // photo yet, or still uses a provider photo. Do not overwrite a gallery /
    // DiceBear choice on the next login.
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        const extracted = extractProviderAvatarFromAuthUser(user)
        if (extracted) {
          const { data: profile } = await supabase
            .from("profiles")
            .select("avatar_url")
            .eq("id", user.id)
            .maybeSingle()
          const current = (profile?.avatar_url as string | null | undefined) ?? null
          if (shouldSyncProviderAvatarOnLogin(current)) {
            const { error: avatarError } = await supabase
              .from("profiles")
              .update({ avatar_url: extracted.url })
              .eq("id", user.id)
            if (avatarError) console.error("[auth/callback] Avatar sync failed:", avatarError.message)
          }
        }
      }
    } catch (err) {
      console.error("[auth/callback] Avatar sync error:", err)
    }

    const forwardedHost = request.headers.get("x-forwarded-host")
    const baseUrl =
      process.env.NODE_ENV === "development"
        ? origin
        : forwardedHost
          ? `https://${forwardedHost}`
          : origin

    // Paramètre pour que le client puisse fermer la popup OAuth sur mobile
    const separator = safeNext.includes("?") ? "&" : "?"
    const redirectUrl = `${baseUrl}${safeNext}${separator}from_auth=1`
    return NextResponse.redirect(redirectUrl)
  } catch (err) {
    console.error("Auth callback exception:", err)
    return NextResponse.redirect(`${errorUrl}?reason=${encodeURIComponent(AUTH_FAILED_REASON)}`)
  }
}