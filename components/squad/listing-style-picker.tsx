"use client"

import { useId, type ReactNode } from "react"
import { cn } from "@/lib/utils"
import { engineOptionLabel } from "@/lib/constants"
import { TagMark } from "@/components/tag-icon"
import { GAME_GENRES, isGameGenre, squadCoverSrc, type SquadCoverMode } from "@/lib/v4-art"
import {
  ACCENT_COLORS,
  LISTING_TAG_LABELS,
  LISTING_TAG_SLUGS,
  MAX_LISTING_TAGS,
  type AccentColor,
  type CardStyle,
  type ListingTagSlug,
} from "@/lib/team-style-schema"
import {
  CARD_STYLE_OPTIONS,
  SQUAD_ACCENT_TOKENS,
  formatListingTagsText,
} from "@/lib/team-style-ui"

export type ListingStylePickerProps = {
  cardStyle: CardStyle
  accentColor: AccentColor
  listingTags: ListingTagSlug[]
  onCardStyleChange: (style: CardStyle) => void
  onAccentColorChange: (accent: AccentColor) => void
  onListingTagsChange: (tags: ListingTagSlug[]) => void
  /** Values reflected immediately in the embedded Live preview card. */
  previewTitle: string
  previewJam?: string
  previewEngine: string
  previewCoverMode: SquadCoverMode
  previewGameGenre: string | null
  previewArtKey?: string
  /** Optional CoverArtworkPicker slot; hidden with a clear note in minimal mode. */
  coverPicker?: ReactNode
  className?: string
}

/**
 * S8 hybrid listing style picker (Option C):
 * Card style (banner vs 4 px minimal accent bar), 6 curated DS-1 accents,
 * up to 4 curated listing tags, and a live preview card laid flat on the form canvas.
 */
export function ListingStylePicker({
  cardStyle,
  accentColor,
  listingTags,
  onCardStyleChange,
  onAccentColorChange,
  onListingTagsChange,
  previewTitle,
  previewJam,
  previewEngine,
  previewCoverMode,
  previewGameGenre,
  previewArtKey,
  coverPicker,
  className,
}: ListingStylePickerProps) {
  const headingId = useId()
  const accentLabelId = useId()
  const tagsLabelId = useId()
  const previewLabelId = useId()

  const atTagLimit = listingTags.length >= MAX_LISTING_TAGS
  const activeGenre = isGameGenre(previewGameGenre) ? previewGameGenre : null
  const activeGenreLabel = activeGenre
    ? GAME_GENRES.find((g) => g.slug === activeGenre)?.label ?? null
    : null
  const coverSrc = squadCoverSrc(
    previewArtKey?.trim() || previewTitle.trim() || previewJam?.trim() || "tide-pool-club",
    previewEngine,
    previewCoverMode,
    activeGenre,
  )
  const flatTagsText = formatListingTagsText(listingTags)

  const engineMeta = previewEngine ? engineOptionLabel(previewEngine) : ""
  const metaParts = [
    previewJam?.trim() || "",
    previewCoverMode === "genre" && activeGenreLabel ? activeGenreLabel : "",
  ].filter(Boolean)

  function toggleTag(slug: ListingTagSlug) {
    if (listingTags.includes(slug)) {
      onListingTagsChange(listingTags.filter((t) => t !== slug))
      return
    }
    if (listingTags.length >= MAX_LISTING_TAGS) return
    onListingTagsChange([...listingTags, slug])
  }

  return (
    <section
      aria-labelledby={headingId}
      data-squad-accent={accentColor}
      className={cn(
        "flex min-w-0 flex-col gap-6 border-t border-border/60 pt-6 dark:border-white/[0.07]",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <h3 id={headingId} className="text-base font-extrabold text-foreground">
          Listing style
        </h3>
        <p className="text-base text-muted-foreground">
          Pick a card style, an accent color, and up to {MAX_LISTING_TAGS} tags for Explore.
        </p>
      </div>

      {/* 1. Card style */}
      <div className="flex min-w-0 flex-col gap-2">
        <span className="text-base font-bold text-foreground">Card layout</span>
        <div
          role="group"
          aria-label="Card layout"
          className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2"
        >
          {CARD_STYLE_OPTIONS.map((option) => {
            const active = cardStyle === option.value
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => onCardStyleChange(option.value)}
                className={cn(
                  "flex min-h-11 min-w-0 flex-col items-start gap-0.5 rounded-xl border px-4 py-2.5 text-left transition-colors motion-reduce:transition-none",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  active
                    ? "border-[var(--squad-accent)] bg-secondary/70 text-foreground"
                    : "border-control-border bg-transparent text-foreground hover:bg-secondary/40",
                )}
              >
                <span className="text-base font-extrabold">{option.label}</span>
                <span className="text-base font-normal text-muted-foreground">{option.hint}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 2. Cover artwork slot (shown for banner, clear note for minimal) */}
      {coverPicker ? (
        cardStyle === "banner" ? (
          <div className="min-w-0">{coverPicker}</div>
        ) : (
          <p className="text-base text-muted-foreground" role="status" aria-live="polite">
            Cover artwork is hidden in Minimal accent bar mode. Switch back to Banner artwork to customize it.
          </p>
        )
      ) : null}

      {/* 3. Curated DS-1 accent colors */}
      <div className="flex min-w-0 flex-col gap-2">
        <span id={accentLabelId} className="text-base font-bold text-foreground">
          Accent color
        </span>
        <div
          role="group"
          aria-labelledby={accentLabelId}
          className="flex min-w-0 flex-wrap gap-2"
        >
          {ACCENT_COLORS.map((color) => {
            const token = SQUAD_ACCENT_TOKENS[color]
            const active = accentColor === color
            return (
              <button
                key={color}
                type="button"
                data-squad-accent={color}
                aria-pressed={active}
                onClick={() => onAccentColorChange(color)}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-xl border px-3.5 text-base font-bold transition-colors motion-reduce:transition-none",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  active
                    ? "border-[var(--squad-accent)] bg-secondary/80 text-foreground"
                    : "border-control-border bg-transparent text-muted-foreground hover:bg-secondary/40 hover:text-foreground",
                )}
              >
                <span
                  aria-hidden="true"
                  className="size-3.5 shrink-0 rounded-full bg-[var(--squad-accent)]"
                />
                <span>{token.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 4. Curated listing tags (max 4, zero free text) */}
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex min-w-0 items-baseline justify-between gap-3">
          <span id={tagsLabelId} className="text-base font-bold text-foreground">
            Listing tags
          </span>
          <span
            aria-live="polite"
            className="text-base font-bold tabular-nums text-muted-foreground"
          >
            {listingTags.length}/{MAX_LISTING_TAGS}
          </span>
        </div>
        <div
          role="group"
          aria-labelledby={tagsLabelId}
          className="flex min-w-0 flex-wrap gap-2"
        >
          {LISTING_TAG_SLUGS.map((slug) => {
            const selected = listingTags.includes(slug)
            const disabled = !selected && atTagLimit
            return (
              <button
                key={slug}
                type="button"
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => toggleTag(slug)}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-xl border px-3.5 text-base font-bold transition-colors motion-reduce:transition-none",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  selected
                    ? "border-[var(--squad-accent)] bg-[var(--squad-accent)] text-[var(--squad-on-accent)]"
                    : "border-control-border bg-transparent text-foreground hover:bg-secondary/40",
                  disabled && "cursor-not-allowed opacity-45 hover:bg-transparent",
                )}
              >
                {LISTING_TAG_LABELS[slug]}
              </button>
            )
          })}
        </div>
      </div>

      {/* 5. Live preview */}
      <div className="flex min-w-0 flex-col gap-2">
        <span id={previewLabelId} className="text-base font-bold text-muted-foreground">
          Live preview
        </span>
        <div
          aria-labelledby={previewLabelId}
          data-squad-accent={accentColor}
          className="max-w-sm overflow-hidden rounded-2xl border border-border/70 bg-card dark:border-white/[0.08]"
        >
          {cardStyle === "minimal" ? (
            <div className="h-1 w-full bg-[var(--squad-accent)]" aria-hidden="true" />
          ) : (
            <div className="relative aspect-[16/9] w-full overflow-hidden border-b-2 border-[var(--squad-accent)] bg-muted/30">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={coverSrc} alt="" aria-hidden="true" className="size-full object-cover" />
            </div>
          )}
          <div className="flex min-w-0 flex-col gap-1.5 p-4">
            <p className="text-lg font-extrabold leading-snug text-foreground [overflow-wrap:anywhere]">
              {previewTitle.trim() || "Your squad name"}
            </p>
            {engineMeta || metaParts.length > 0 ? (
              <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-base font-semibold text-muted-foreground">
                {previewEngine ? (
                  <span className="inline-flex items-center gap-1.5">
                    <TagMark kind="engine" value={previewEngine} size="xs" />
                    <span>{engineMeta}</span>
                  </span>
                ) : null}
                {metaParts.length > 0 ? (
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {previewEngine ? "\u00b7 " : ""}
                    {metaParts.join(" \u00b7 ")}
                  </span>
                ) : null}
              </p>
            ) : null}
            {flatTagsText ? (
              <p className="min-w-0 text-base text-muted-foreground [overflow-wrap:anywhere]">
                {flatTagsText}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}
