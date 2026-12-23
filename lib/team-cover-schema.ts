import { z } from "zod"

/** Cover mode of a squad card: engine art (default) or a game-genre art. */
export const COVER_MODES = ["engine", "genre"] as const
export type CoverMode = (typeof COVER_MODES)[number]
export const DEFAULT_COVER_MODE: CoverMode = "engine"

/** Allowed `teams.game_genre` slugs (same list as the DB CHECK constraint). */
export const GAME_GENRE_SLUGS = [
  "platformer",
  "cozy",
  "horror",
  "rpg",
  "puzzle",
  "scifi",
  "arcade",
  "narrative",
  "strategy",
  "rhythm",
  "shooter",
  "survival",
] as const
export type GameGenreSlug = (typeof GAME_GENRE_SLUGS)[number]

/** Columns to add to a teams select when the cover is needed (after the staging/prod migration). */
export const TEAM_COVER_COLUMNS = "cover_mode, game_genre" as const

const emptyToNull = (v: unknown) =>
  v === undefined || v === null || (typeof v === "string" && v.trim() === "") ? null : v

export const coverModeSchema = z.preprocess(
  (v) => (emptyToNull(v) === null ? DEFAULT_COVER_MODE : v),
  z.enum(COVER_MODES, { message: "Invalid cover mode." }),
)

export const gameGenreSchema = z.preprocess(
  emptyToNull,
  z.enum(GAME_GENRE_SLUGS, { message: "Invalid game genre." }).nullable(),
)

/** Shape shared by the create and update team schemas. */
export const teamCoverFields = {
  coverMode: coverModeSchema.optional(),
  gameGenre: gameGenreSchema.optional(),
}

export type TeamCoverInput = { coverMode?: unknown; gameGenre?: unknown }
export type TeamCoverValue = { cover_mode: CoverMode; game_genre: GameGenreSlug | null }

/**
 * Normalizes the cover pair. `genre` requires a valid genre; `engine` always
 * stores `game_genre = null`.
 */
export function normalizeTeamCover(
  input: TeamCoverInput,
): { ok: true; value: TeamCoverValue } | { ok: false; error: string; path: "coverMode" | "gameGenre" } {
  const mode = coverModeSchema.safeParse(input.coverMode)
  if (!mode.success) return { ok: false, error: "Invalid cover mode.", path: "coverMode" }
  const genre = gameGenreSchema.safeParse(input.gameGenre)
  if (!genre.success) return { ok: false, error: "Invalid game genre.", path: "gameGenre" }
  if (mode.data === "genre") {
    if (!genre.data) return { ok: false, error: "Pick a game genre for the genre cover.", path: "gameGenre" }
    return { ok: true, value: { cover_mode: "genre", game_genre: genre.data } }
  }
  return { ok: true, value: { cover_mode: "engine", game_genre: null } }
}

/** superRefine helper for Zod object schemas carrying `coverMode` / `gameGenre`. */
export function refineTeamCover(data: TeamCoverInput, ctx: z.RefinementCtx) {
  const result = normalizeTeamCover(data)
  if (!result.ok) ctx.addIssue({ code: "custom", message: result.error, path: [result.path] })
}
