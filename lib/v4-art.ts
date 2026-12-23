/**
 * INT-8: deterministic v4 SVG illustrations from the v4 mockup (public/art/*).
 * Zero DB columns: every squad, jam and jammer gets a stable illustration from its id or slug.
 * UI-ART-ENGINE-1: squad cover + tile are a matched pair. Recognized engines use that engine's
 * logo art; unknown / unset engines pick only from engine-neutral pairs (no engine logos).
 */

type SquadArtPair = {
  cover: string
  tile: string
}

const GODOT_PAIRS: readonly SquadArtPair[] = [
  { cover: "/art/squad-cozy-crabs.svg", tile: "/art/tile-cozy-crabs.svg" },
  { cover: "/art/squad-lantern-drift.svg", tile: "/art/tile-lantern-drift.svg" },
  { cover: "/art/squad-tide-ledger.svg", tile: "/art/tile-tide-ledger.svg" },
]

const UNITY_PAIRS: readonly SquadArtPair[] = [
  { cover: "/art/squad-moss-mirrors.svg", tile: "/art/tile-moss-mirrors.svg" },
  { cover: "/art/squad-salt-signal.svg", tile: "/art/tile-salt-signal.svg" },
]

const UNREAL_PAIRS: readonly SquadArtPair[] = [
  { cover: "/art/squad-pixel-orchard.svg", tile: "/art/tile-pixel-orchard.svg" },
]

const GAMEMAKER_PAIRS: readonly SquadArtPair[] = [
  { cover: "/art/squad-neon-koi.svg", tile: "/art/tile-neon-koi.svg" },
]

const DEFOLD_PAIRS: readonly SquadArtPair[] = [
  { cover: "/art/squad-quiet-arcade.svg", tile: "/art/tile-quiet-arcade.svg" },
]

const CONSTRUCT_PAIRS: readonly SquadArtPair[] = [
  { cover: "/art/squad-starlight-relay.svg", tile: "/art/tile-starlight-relay.svg" },
]

/** 100% engine-neutral pairs: geometric Bureau de jam art, zero engine logos. */
const NEUTRAL_PAIRS: readonly SquadArtPair[] = [
  { cover: "/art/squad-paper-desk.svg", tile: "/art/tile-paper-desk.svg" },
  { cover: "/art/squad-jam-notebook.svg", tile: "/art/tile-jam-notebook.svg" },
  { cover: "/art/squad-night-ink.svg", tile: "/art/tile-night-ink.svg" },
  { cover: "/art/squad-desk-lamp.svg", tile: "/art/tile-desk-lamp.svg" },
]

const ENGINE_PAIRS: Record<string, readonly SquadArtPair[]> = {
  godot: GODOT_PAIRS,
  unity: UNITY_PAIRS,
  unreal: UNREAL_PAIRS,
  gamemaker: GAMEMAKER_PAIRS,
  defold: DEFOLD_PAIRS,
  construct: CONSTRUCT_PAIRS,
}

const JAM_COVERS = [
  "/art/jam-gmtk.svg",
  "/art/jam-brackeys.svg",
  "/art/jam-ld.svg",
  "/art/jam-mini.svg",
] as const

/** Subtle dot-tinted header strips for v4 jammer cards (Bureau de jam palette, dark & light safe). */
const JAMMER_BANNER_TONES = [
  "bg-teal/15",
  "bg-lavender/15",
  "bg-peach/15",
  "bg-pink/15",
  "bg-mint/15",
] as const

const NEUTRAL_ENGINE_KEYS = new Set(["", "any", "custom", "other", "none", "null", "undefined"])

export function stableArtHash(key: string): number {
  let h = 2166136261
  const s = key || "default"
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * Canonical engine key for art selection. Matches stored keys and free-text labels
 * such as "Unreal Engine 5", "Unity 3D", or "Godot 4". Unknown engines return null.
 */
export function normalizeSquadArtEngine(engine?: string | null): string | null {
  const raw = (engine ?? "").trim().toLowerCase()
  if (!raw || NEUTRAL_ENGINE_KEYS.has(raw)) return null
  if (raw.includes("unreal") || raw === "ue4" || raw === "ue5" || raw.startsWith("ue ")) return "unreal"
  if (raw.includes("unity")) return "unity"
  if (raw.includes("godot")) return "godot"
  if (raw.includes("gamemaker") || raw.includes("game maker") || raw.includes("game-maker")) return "gamemaker"
  if (raw.includes("defold")) return "defold"
  if (raw.includes("construct")) return "construct"
  return null
}

function pickPair(pairs: readonly SquadArtPair[], idOrSlug: string): SquadArtPair {
  return pairs[stableArtHash(idOrSlug) % pairs.length]
}

/** Shared cover + tile pair so banner and icon always use the same theme. */
export function squadArtPair(idOrSlug: string, engine?: string | null): SquadArtPair {
  const key = normalizeSquadArtEngine(engine)
  const pairs = (key && ENGINE_PAIRS[key]) || NEUTRAL_PAIRS
  return pickPair(pairs, idOrSlug)
}

/** BATCH-FRONT-1: optional "Game style" covers, one matched cover + tile pair per genre. */
export type GameGenre =
  | "platformer"
  | "cozy"
  | "horror"
  | "rpg"
  | "puzzle"
  | "scifi"
  | "arcade"
  | "narrative"
  | "strategy"
  | "rhythm"
  | "shooter"
  | "survival"

export type SquadCoverMode = "engine" | "genre"

export const GAME_GENRES: readonly { slug: GameGenre; label: string }[] = [
  { slug: "platformer", label: "Platformer" },
  { slug: "cozy", label: "Cozy" },
  { slug: "horror", label: "Horror" },
  { slug: "rpg", label: "RPG" },
  { slug: "puzzle", label: "Puzzle" },
  { slug: "scifi", label: "Sci-fi" },
  { slug: "arcade", label: "Arcade" },
  { slug: "narrative", label: "Narrative" },
  { slug: "strategy", label: "Strategy" },
  { slug: "rhythm", label: "Rhythm" },
  { slug: "shooter", label: "Shooter" },
  { slug: "survival", label: "Survival" },
]

export const GENRE_ART_PAIRS: Record<GameGenre, SquadArtPair> = Object.fromEntries(
  GAME_GENRES.map(({ slug }) => [slug, { cover: `/art/genre-${slug}.svg`, tile: `/art/tile-genre-${slug}.svg` }]),
) as Record<GameGenre, SquadArtPair>

export function isGameGenre(value: string | null | undefined): value is GameGenre {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(GENRE_ART_PAIRS, value)
}

/** Genre pair when the squad opted into "Game style" with a valid slug, else null (engine fallback). */
function genrePair(coverMode?: SquadCoverMode | null, gameGenre?: string | null): SquadArtPair | null {
  if (coverMode !== "genre") return null
  const slug = (gameGenre ?? "").trim().toLowerCase()
  return isGameGenre(slug) ? GENRE_ART_PAIRS[slug] : null
}

export function squadCoverSrc(
  idOrSlug: string,
  engine?: string | null,
  coverMode?: SquadCoverMode | null,
  gameGenre?: string | null,
): string {
  return (genrePair(coverMode, gameGenre) ?? squadArtPair(idOrSlug, engine)).cover
}

export function squadTileSrc(
  idOrSlug: string,
  engine?: string | null,
  coverMode?: SquadCoverMode | null,
  gameGenre?: string | null,
): string {
  return (genrePair(coverMode, gameGenre) ?? squadArtPair(idOrSlug, engine)).tile
}

export function jamCoverSrc(nameOrId: string): string {
  const lower = (nameOrId || "").toLowerCase()
  if (lower.includes("gmtk")) return "/art/jam-gmtk.svg"
  if (lower.includes("brackeys")) return "/art/jam-brackeys.svg"
  if (lower.includes("ludum") || /\bld\b/.test(lower)) return "/art/jam-ld.svg"
  if (lower.includes("mini")) return "/art/jam-mini.svg"
  return JAM_COVERS[stableArtHash(nameOrId) % JAM_COVERS.length]
}

export function jammerBannerTone(idOrName: string): string {
  return JAMMER_BANNER_TONES[stableArtHash(idOrName) % JAMMER_BANNER_TONES.length]
}
