/**
 * INT-8: deterministic v4 SVG illustrations from the v4 mockup (public/art/*).
 * Zero DB columns: every squad, jam and jammer gets a stable illustration from its id or slug.
 */

const SQUAD_COVERS = [
  "/art/squad-cozy-crabs.svg",
  "/art/squad-lantern-drift.svg",
  "/art/squad-moss-mirrors.svg",
  "/art/squad-neon-koi.svg",
  "/art/squad-pixel-orchard.svg",
  "/art/squad-quiet-arcade.svg",
  "/art/squad-salt-signal.svg",
  "/art/squad-tide-ledger.svg",
  "/art/squad-starlight-relay.svg",
] as const

const SQUAD_TILES = [
  "/art/tile-cozy-crabs.svg",
  "/art/tile-lantern-drift.svg",
  "/art/tile-moss-mirrors.svg",
  "/art/tile-neon-koi.svg",
  "/art/tile-pixel-orchard.svg",
  "/art/tile-quiet-arcade.svg",
  "/art/tile-salt-signal.svg",
  "/art/tile-tide-ledger.svg",
] as const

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

export function stableArtHash(key: string): number {
  let h = 2166136261
  const s = key || "default"
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function squadCoverSrc(idOrSlug: string): string {
  return SQUAD_COVERS[stableArtHash(idOrSlug) % SQUAD_COVERS.length]
}

export function squadTileSrc(idOrSlug: string): string {
  return SQUAD_TILES[stableArtHash(idOrSlug) % SQUAD_TILES.length]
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
