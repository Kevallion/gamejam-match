import { createClient } from "@/lib/supabase/server"
import { safeRelativeNextPath } from "@/lib/safe-next-path"
import { NextResponse } from "next/server"

export const dynamic = "force-dynamic"

const SIGN_IN_START_ERROR = "Could not start sign-in."

function resolveAuthOrigin(request: Request): string {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (fromEnv) {
    try {
      return new URL(fromEnv).origin
    } catch {
      // Ignore an invalid configured site URL and fall through.
    }
  }
  try {
    return new URL(request.url).origin
  } catch {
    return "http://localhost:3000"
  }
}

function sanitizedAuthError(error: { code?: string | null; status?: number | null } | null | undefined) {
  return {
    code: error?.code ?? null,
    status: error?.status ?? null,
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const next = safeRelativeNextPath(searchParams.get("next"), "/")

  const origin = resolveAuthOrigin(request)
  const redirectTo = `${origin}/auth/callback?next=${encodeURIComponent(next)}`

  try {
    const supabase = await createClient()

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "discord",
      options: {
        redirectTo,
        skipBrowserRedirect: true,
      },
    })

    if (error || !data?.url) {
      console.error("[auth-url] Discord OAuth start failed:", sanitizedAuthError(error))
      return NextResponse.json({ error: SIGN_IN_START_ERROR }, { status: 400 })
    }

    try {
      const res = await fetch(data.url, { redirect: "manual" })

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location")
        if (location) {
          return NextResponse.json({ url: location })
        }
      }
    } catch (fetchErr) {
      console.error("fetch redirect error:", fetchErr)
    }

    return NextResponse.json({ url: data.url })
  } catch (err) {
    console.error("[auth-url] unexpected failure:", sanitizedAuthError(err as { code?: string | null; status?: number | null }))
    return NextResponse.json({ error: SIGN_IN_START_ERROR }, { status: 500 })
  }
}
