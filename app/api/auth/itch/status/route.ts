import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import {
  getCanUserUnlinkItch,
  getItchConnectionForUser,
} from "@/lib/itch-oauth-server"

export async function GET() {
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

  const connection = await getItchConnectionForUser(user.id)
  if (!connection) {
    return NextResponse.json(
      { connected: false, connection: null, canUnlink: false },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    )
  }

  const canUnlink = await getCanUserUnlinkItch(user.id)
  return NextResponse.json(
    { connected: true, connection, canUnlink },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  )
}
