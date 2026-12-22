import { revalidatePath } from "next/cache"
import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { unlinkItchConnectionForUser } from "@/lib/itch-oauth-server"

export async function POST() {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    )
  }

  const result = await unlinkItchConnectionForUser(user.id)
  if (!result.ok) {
    const status =
      result.code === "NOT_CONNECTED"
        ? 404
        : result.code === "LAST_LOGIN_METHOD"
          ? 409
          : 500
    return NextResponse.json(
      { error: result.error, code: result.code },
      { status, headers: { "Cache-Control": "no-store" } },
    )
  }

  revalidatePath("/dashboard")
  revalidatePath("/jammer/" + user.id)
  return NextResponse.json(
    { ok: true, revokedUpstream: result.revokedUpstream },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  )
}
