import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { hasSupabaseAuthCookie, isPrivateNoStorePath } from "@/lib/supabase/proxy-rules"

function applyPrivateNoStore(request: NextRequest, response: NextResponse): NextResponse {
  if (isPrivateNoStorePath(request.nextUrl.pathname)) {
    response.headers.set("Cache-Control", "private, no-store")
  }
  return response
}

/**
 * Met à jour la session Supabase (refresh des tokens).
 * Ne redirige JAMAIS vers /login sur les routes d'auth pour éviter les boucles.
 */
export async function updateSession(request: NextRequest) {
  // USAGE-2: no Supabase session cookie (anonymous visitor, bot, crawler) = nothing to validate or refresh.
  // Skip the getUser() network call. Private pages still get their no-store header; the / redirect only
  // applies to signed-in users, so it is not needed here. Auth checks stay in pages, actions and routes.
  if (!hasSupabaseAuthCookie(request.cookies.getAll().map((cookie) => cookie.name))) {
    return applyPrivateNoStore(request, NextResponse.next({ request }))
  }

  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // IMPORTANT: Ne pas exécuter de code entre createServerClient et getSession/getUser
  let user = null
  try {
    const { data } = await supabase.auth.getUser()
    user = data.user
  } catch {
    // refresh_token_not_found : session invalide, on signe out pour nettoyer les cookies.
    // Scope local : ne révoque que la session de ce navigateur, pas celles des autres appareils.
    await supabase.auth.signOut({ scope: "local" })
  }

  // Keep `/` statically cacheable for visitors: authenticated jammers get the v4 signed-in home instead.
  // INT-7: rewrite (not redirect) to the internal /home route, so the URL stays `/` and "Home" in the v4
  // bar lands on the signed-in home. The response is personal: never stored.
  if (request.nextUrl.pathname === "/" && user) {
    const url = request.nextUrl.clone()
    url.pathname = "/home"
    const rewriteResponse = NextResponse.rewrite(url, { request })
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      rewriteResponse.cookies.set(cookie)
    })
    rewriteResponse.headers.set("Cache-Control", "private, no-store")
    return rewriteResponse
  }

  return applyPrivateNoStore(request, supabaseResponse)
}
