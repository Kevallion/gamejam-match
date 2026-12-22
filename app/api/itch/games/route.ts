import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { listSelectableItchGamesForUser } from "@/lib/itch-oauth-server"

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

  const result = await listSelectableItchGamesForUser(user.id)
  if (!result.ok) {
    const status =
      result.code === "ITCH_NOT_CONNECTED"
        ? 404
        : result.code === "ITCH_TOKEN_REVOKED"
          ? 401
          : 502
    return NextResponse.json(
      { error: result.error, code: result.code },
      { status, headers: { "Cache-Control": "no-store" } },
    )
  }

  return NextResponse.json(
    {
      connected: true,
      games: result.games,
      importedCount: result.importedCount,
      maxGames: result.maxGames,
      remainingSlots: result.remainingSlots,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  )
}
