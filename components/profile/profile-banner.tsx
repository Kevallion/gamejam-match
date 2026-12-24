"use client"

import { cn } from "@/lib/utils"
import {
  BANNER_PRESET_META,
  profileAccentStyle,
  type BannerPreset,
} from "@/lib/profile-style-ui"

type ProfileBannerProps = {
  preset: BannerPreset
  compact?: boolean
  className?: string
}

/**
 * Restrained geometric vector banner for S7 profile customization.
 * Uses CSS variables that adapt cleanly to dark and warm-cream .light modes.
 */
export function ProfileBanner({ preset, compact = false, className }: ProfileBannerProps) {
  if (preset === "none") return null

  const meta = BANNER_PRESET_META[preset]
  const style = profileAccentStyle(meta.accent)

  return (
    <div
      aria-hidden="true"
      data-banner-preset={preset}
      style={style}
      className={cn(
        "profile-accent-scope relative w-full overflow-hidden rounded-xl border border-border/60 bg-muted/30 dark:border-white/[0.07]",
        compact ? "h-12" : "h-24 sm:h-28",
        className,
      )}
    >
      <div
        className="absolute inset-x-0 top-0 h-1"
        style={{ backgroundColor: "var(--profile-accent)" }}
      />

      {preset === "teal-grid" ? (
        <svg viewBox="0 0 800 140" preserveAspectRatio="xMidYMid slice" className="size-full">
          <defs>
            <pattern id="s7-teal-grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path
                d="M 32 0 L 0 0 0 32"
                fill="none"
                stroke="var(--profile-accent)"
                strokeOpacity="0.22"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="800" height="140" fill="url(#s7-teal-grid)" />
          <rect x="64" y="32" width="64" height="32" fill="var(--profile-accent)" fillOpacity="0.14" />
          <rect x="640" y="64" width="96" height="32" fill="var(--profile-accent)" fillOpacity="0.12" />
        </svg>
      ) : null}

      {preset === "lavender-wave" ? (
        <svg viewBox="0 0 800 140" preserveAspectRatio="xMidYMid slice" className="size-full">
          <path
            d="M0 92 Q 160 44, 320 84 T 640 72 T 800 88 L 800 140 L 0 140 Z"
            fill="var(--profile-accent)"
            fillOpacity="0.12"
          />
          <path
            d="M0 92 Q 160 44, 320 84 T 640 72 T 800 88"
            fill="none"
            stroke="var(--profile-accent)"
            strokeOpacity="0.45"
            strokeWidth="2"
          />
          <path
            d="M0 112 Q 200 72, 400 104 T 800 100"
            fill="none"
            stroke="var(--profile-accent)"
            strokeOpacity="0.25"
            strokeWidth="1.5"
          />
        </svg>
      ) : null}

      {preset === "amber-dots" ? (
        <svg viewBox="0 0 800 140" preserveAspectRatio="xMidYMid slice" className="size-full">
          <defs>
            <pattern id="s7-amber-dots" width="24" height="24" patternUnits="userSpaceOnUse">
              <circle cx="12" cy="12" r="2" fill="var(--profile-accent)" fillOpacity="0.3" />
            </pattern>
          </defs>
          <rect width="800" height="140" fill="url(#s7-amber-dots)" />
          <circle cx="700" cy="48" r="28" fill="var(--profile-accent)" fillOpacity="0.12" />
        </svg>
      ) : null}

      {preset === "rose-horizon" ? (
        <svg viewBox="0 0 800 140" preserveAspectRatio="xMidYMid slice" className="size-full">
          <line x1="0" y1="88" x2="800" y2="88" stroke="var(--profile-accent)" strokeOpacity="0.45" strokeWidth="1.5" />
          <line x1="0" y1="104" x2="800" y2="104" stroke="var(--profile-accent)" strokeOpacity="0.25" strokeWidth="1.25" />
          <line x1="0" y1="118" x2="800" y2="118" stroke="var(--profile-accent)" strokeOpacity="0.15" strokeWidth="1" />
          <path
            d="M 560 88 A 56 56 0 0 1 672 88 Z"
            fill="var(--profile-accent)"
            fillOpacity="0.18"
          />
        </svg>
      ) : null}

      {preset === "sky-nodes" ? (
        <svg viewBox="0 0 800 140" preserveAspectRatio="xMidYMid slice" className="size-full">
          <g stroke="var(--profile-accent)" strokeOpacity="0.28" strokeWidth="1.5" fill="none">
            <path d="M 60 96 L 180 46 L 320 82 L 470 38 L 620 76 L 740 42" />
            <path d="M 180 46 L 260 112 L 470 38" />
          </g>
          <g fill="var(--profile-accent)" fillOpacity="0.55">
            <circle cx="60" cy="96" r="4" />
            <circle cx="180" cy="46" r="4.5" />
            <circle cx="260" cy="112" r="3.5" />
            <circle cx="320" cy="82" r="4" />
            <circle cx="470" cy="38" r="5" />
            <circle cx="620" cy="76" r="4" />
            <circle cx="740" cy="42" r="4.5" />
          </g>
        </svg>
      ) : null}

      {preset === "neutral-slate" ? (
        <svg viewBox="0 0 800 140" preserveAspectRatio="xMidYMid slice" className="size-full">
          <defs>
            <pattern id="s7-neutral-slate" width="40" height="40" patternUnits="userSpaceOnUse" patternTransform="rotate(25)">
              <line x1="0" y1="0" x2="0" y2="40" stroke="var(--profile-accent)" strokeOpacity="0.2" strokeWidth="1.5" />
            </pattern>
          </defs>
          <rect width="800" height="140" fill="url(#s7-neutral-slate)" />
        </svg>
      ) : null}
    </div>
  )
}
