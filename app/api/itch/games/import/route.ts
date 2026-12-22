import { revalidatePath } from "next/cache"
import { NextResponse } from "next/server"
import { z } from "zod"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { MAX_ITCH_GAMES_PER_PROFILE } from "@/lib/itch-game-url"
import { PROFILE_ITCH_GAMES_COLUMNS, isMissingItchGamesTableError } from "@/lib/itch-games"
import type { ProfileItchGame } from "@/lib/itch-games-schema"
import { selectGamesForImport } from "@/lib/itch-oauth"
import { listSelectableItchGamesForUser } from "@/lib/itch-oauth-server"

const importSelectionBodySchema = z.object({
  itchGameIds: z
    .array(z.number().int().positive("Invalid itch.io game ID."))
    .min(1, "Select at least one itch.io game to import.")
    .max(
      MAX_ITCH_GAMES_PER_PROFILE,
      "Cannot import more than " + MAX_ITCH_GAMES_PER_PROFILE + " games at once.",
    ),
})

export async function POST(request: Request) {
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

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body.", code: "INVALID_INPUT" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    )
  }

  const parsed = importSelectionBodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid game selection.",
        code: "INVALID_INPUT",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    )
  }

  // Re-fetch user's own itch.io games list server-side so client cannot spoof URLs or IDs.
  const listed = await listSelectableItchGamesForUser(user.id)
  if (!listed.ok) {
    const status =
      listed.code === "ITCH_NOT_CONNECTED"
        ? 404
        : listed.code === "ITCH_TOKEN_REVOKED"
          ? 401
          : 502
    return NextResponse.json(
      { error: listed.error, code: listed.code },
      { status, headers: { "Cache-Control": "no-store" } },
    )
  }

  const selection = selectGamesForImport({
    requestedItchGameIds: parsed.data.itchGameIds,
    availableGames: listed.games,
    existingCount: listed.importedCount,
    maxGames: MAX_ITCH_GAMES_PER_PROFILE,
  })

  if (!selection.ok) {
    return NextResponse.json(
      { error: selection.error, code: selection.code },
      {
        status: selection.code === "LIMIT_REACHED" ? 409 : 400,
        headers: { "Cache-Control": "no-store" },
      },
    )
  }

  if (selection.gamesToInsert.length === 0) {
    return NextResponse.json(
      {
        imported: [],
        skippedAlreadyImported: selection.skippedAlreadyImported,
        totalImportedCount: listed.importedCount,
        maxGames: MAX_ITCH_GAMES_PER_PROFILE,
        remainingSlots: listed.remainingSlots,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    )
  }

  // Server-only write path: 'oauth_import' rows are never writable by client JWTs (RLS).
  const adminDb = createAdminClient()
  const { data: existingOrderRows, error: orderErr } = await adminDb
    .from("profile_itch_games")
    .select("sort_order")
    .eq("user_id", user.id)

  if (orderErr) {
    if (isMissingItchGamesTableError(orderErr)) {
      return NextResponse.json(
        { error: "Shipped games storage is not enabled yet.", code: "MIGRATION_PENDING" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      )
    }
    return NextResponse.json(
      { error: "Could not read existing games order.", code: "UNKNOWN" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    )
  }

  let nextSortOrder =
    (existingOrderRows ?? []).reduce(
      (max, row) => Math.max(max, (row.sort_order as number | null) ?? 0),
      -1,
    ) + 1

  const rowsToInsert = selection.gamesToInsert.map((game) => {
    const sortOrder = Math.min(nextSortOrder++, 1000)
    return {
      user_id: user.id,
      itch_url: game.itchUrl,
      itch_creator: game.itchCreator,
      itch_slug: game.itchSlug,
      itch_game_id: game.itchGameId,
      title: game.title,
      summary: game.summary,
      thumbnail_url: game.thumbnailUrl,
      published_year: game.publishedYear,
      source: "oauth_import" as const,
      sort_order: sortOrder,
    }
  })

  const { data: inserted, error: insertError } = await adminDb
    .from("profile_itch_games")
    .insert(rowsToInsert)
    .select(PROFILE_ITCH_GAMES_COLUMNS)

  if (insertError) {
    if (insertError.code === "23514") {
      return NextResponse.json(
        { error: "You can showcase up to " + MAX_ITCH_GAMES_PER_PROFILE + " shipped games.", code: "LIMIT_REACHED" },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      )
    }
    if (insertError.code === "23505") {
      return NextResponse.json(
        {
          error: "One or more selected games are already on your profile.",
          code: "DUPLICATE",
        },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      )
    }
    return NextResponse.json(
      { error: "Could not save selected itch.io games right now.", code: "UNKNOWN" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    )
  }

  // Update last_synced_at metadata (best-effort, non-blocking).
  try {
    await adminDb
      .from("user_itch_connections")
      .update({ last_synced_at: new Date().toISOString() })
      .eq("user_id", user.id)
  } catch {
    // ignore metadata timestamp update failure
  }

  const importedGames = (inserted ?? []) as ProfileItchGame[]
  const totalImportedCount = listed.importedCount + importedGames.length
  const remainingSlots = Math.max(0, MAX_ITCH_GAMES_PER_PROFILE - totalImportedCount)

  revalidatePath("/dashboard")
  revalidatePath("/jammer/" + user.id)
  revalidatePath("/showcase")

  return NextResponse.json(
    {
      imported: importedGames,
      skippedAlreadyImported: selection.skippedAlreadyImported,
      totalImportedCount,
      maxGames: MAX_ITCH_GAMES_PER_PROFILE,
      remainingSlots,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  )
}
