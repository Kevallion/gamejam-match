"use client"

import { useId } from "react"
import { cn } from "@/lib/utils"
import { GAME_GENRES, isGameGenre, squadCoverSrc, type SquadCoverMode } from "@/lib/v4-art"

type CoverArtworkPickerProps = {
  /** Stable key for the engine fallback art (squad id or name). */
  artKey: string
  engine: string
  coverMode: SquadCoverMode
  gameGenre: string | null
  onCoverModeChange: (mode: SquadCoverMode) => void
  onGameGenreChange: (genre: string) => void
  className?: string
}

const MODES: readonly { value: SquadCoverMode; label: string }[] = [
  { value: "engine", label: "Engine" },
  { value: "genre", label: "Game style" },
]

/**
 * BATCH-FRONT-1: "Cover artwork" choice, laid flat on the form canvas.
 * Engine keeps the engine art; Game style picks one of 12 genre covers.
 */
export function CoverArtworkPicker({
  artKey,
  engine,
  coverMode,
  gameGenre,
  onCoverModeChange,
  onGameGenreChange,
  className,
}: CoverArtworkPickerProps) {
  const headingId = useId()
  const hintId = useId()
  const activeGenre = isGameGenre(gameGenre) ? gameGenre : null
  const previewSrc = squadCoverSrc(artKey || "tide-pool-club", engine, coverMode, activeGenre)
  const activeLabel =
    coverMode === "genre"
      ? GAME_GENRES.find((g) => g.slug === activeGenre)?.label ?? "Pick a game style"
      : engine
        ? "Matches your engine"
        : "Neutral art until you pick an engine"

  return (
    <section
      aria-labelledby={headingId}
      className={cn("flex min-w-0 flex-col gap-4 border-t border-border/60 pt-6 dark:border-white/[0.07]", className)}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <h3 id={headingId} className="text-base font-extrabold text-foreground">
          Cover artwork
        </h3>
        <p id={hintId} className="text-base text-muted-foreground">
          Shown on your listing and squad page.
        </p>
      </div>

      <div
        role="radiogroup"
        aria-labelledby={headingId}
        aria-describedby={hintId}
        className="inline-flex w-full max-w-sm rounded-xl bg-secondary/60 p-1"
      >
        {MODES.map((mode) => {
          const checked = coverMode === mode.value
          return (
            <button
              key={mode.value}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => onCoverModeChange(mode.value)}
              className={cn(
                "min-h-11 flex-1 rounded-lg px-4 text-base font-bold transition-colors motion-reduce:transition-none",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                checked ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {mode.label}
            </button>
          )
        })}
      </div>

      <div className="flex min-w-0 flex-col gap-4 md:flex-row md:items-start md:gap-6">
        <figure className="flex min-w-0 flex-col gap-2 md:w-64 md:shrink-0">
          <div className="aspect-[16/10] w-full overflow-hidden rounded-xl bg-muted/30">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewSrc} alt="" aria-hidden="true" className="size-full object-cover" />
          </div>
          <figcaption className="text-base text-muted-foreground" aria-live="polite">
            {activeLabel}
          </figcaption>
        </figure>

        {coverMode === "genre" ? (
          <div
            role="group"
            aria-label="Game style"
            className="grid min-w-0 flex-1 grid-cols-3 gap-2 min-[480px]:grid-cols-4 lg:grid-cols-6 md:grid-cols-4"
          >
            {GAME_GENRES.map((genre) => {
              const selected = activeGenre === genre.slug
              return (
                <button
                  key={genre.slug}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onGameGenreChange(genre.slug)}
                  className={cn(
                    "flex min-h-11 min-w-0 flex-col items-center gap-1 rounded-xl p-1.5 text-base font-bold transition-colors motion-reduce:transition-none",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                    selected
                      ? "text-foreground ring-2 ring-teal"
                      : "text-muted-foreground hover:bg-muted/40 hover:text-foreground",
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/art/tile-genre-${genre.slug}.svg`}
                    alt=""
                    aria-hidden="true"
                    width={120}
                    height={120}
                    className="aspect-square w-full max-w-16 rounded-lg object-cover"
                  />
                  <span className="w-full truncate text-center">{genre.label}</span>
                </button>
              )
            })}
          </div>
        ) : null}
      </div>
    </section>
  )
}
