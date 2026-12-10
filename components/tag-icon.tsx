"use client"

import type { CSSProperties, ReactNode } from "react"
import { Coffee, Cpu } from "lucide-react"
import { siConstruct3, siGamemaker, siGodotengine, siUnity, siUnrealengine } from "simple-icons"
import { DEFOLD_MARK_PATH, GDEVELOP_MARK_PATH } from "@/lib/official-engine-marks"
import {
  ENGINE_TONE_TOKEN,
  EXPERIENCE_RANK,
  EXPERIENCE_STYLES,
  JAM_STYLE_STYLES,
  LANGUAGE_ISO,
  LANGUAGE_OPTION_VALUE_ALIASES,
  ROLE_OPTIONS,
  ROLE_STYLES,
  programmingLanguageOption,
  engineOptionKey,
  engineOptionLabel,
  languageOptionLabel,
} from "@/lib/constants"
import { ROLE_ICON, STYLE_ICON } from "@/lib/icons"
import { cn } from "@/lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

export type TagKind = "role" | "engine" | "language" | "level" | "style" | "code"

/**
 * Dense squad-card sizes (DS-24). Text stays at the 16px MASTER floor.
 * `compact` = 24px marks (roles, level gauge); `mini` = 20px marks (footer engine / language, as in prod).
 */
type TagSize = "mini" | "compact" | "xs" | "sm" | "md"

const PILL: Record<TagSize, string> = {
  mini: "size-5 text-base leading-none",
  compact: "size-6 text-base leading-none",
  xs: "size-8 text-base",
  sm: "size-8 text-base",
  md: "size-10 text-base",
}

const ICON: Record<TagSize, string> = {
  mini: "size-3",
  compact: "size-3.5",
  xs: "size-3",
  sm: "size-3.5",
  md: "size-5",
}

/**
 * Official engine marks.
 * simple-icons (CC0), slugs checked against 16.36:
 * godot → godotengine, unity → unity, unreal → unrealengine,
 * gamemaker → gamemaker, construct → construct3 ("Construct 3").
 * defold and gdevelop are single-path traces of the logos the site owner
 * supplied (navy / white gaps are cut out). pico8 and custom have no mark.
 */
type EngineMark = {
  path?: string
  /** Brand hex without #. Omitted when that hex would disappear (white/black). */
  hex?: string
  /** simple-icons slug when the path comes from that package. */
  slug?: string
  /** Owner-supplied logo traced as one evenodd path. */
  evenOdd?: boolean
  verified: boolean
}

const ENGINE_MARK: Record<string, EngineMark> = {
  godot: { path: siGodotengine.path, hex: siGodotengine.hex, slug: siGodotengine.slug, verified: true },
  unity: { path: siUnity.path, slug: siUnity.slug, verified: true },
  unreal: { path: siUnrealengine.path, slug: siUnrealengine.slug, verified: true },
  gamemaker: { path: siGamemaker.path, slug: siGamemaker.slug, verified: true },
  construct: { path: siConstruct3.path, hex: siConstruct3.hex, slug: siConstruct3.slug, verified: true },
  defold: { path: DEFOLD_MARK_PATH, hex: "F86020", evenOdd: true, verified: true },
  gdevelop: { path: GDEVELOP_MARK_PATH, hex: "4A90D9", evenOdd: true, verified: true },
  pico8: { verified: false },
  custom: { verified: false },
  any: { verified: false },
}

const EXPECTED_ENGINE_SLUG: Record<string, string> = {
  godot: "godotengine",
  unity: "unity",
  unreal: "unrealengine",
  gamemaker: "gamemaker",
  construct: "construct3",
}

for (const [value, slug] of Object.entries(EXPECTED_ENGINE_SLUG)) {
  if (ENGINE_MARK[value]?.slug !== slug) {
    throw new Error(`Engine ${value} must use simple-icons slug ${slug}`)
  }
}

function roleLabel(value: string): string {
  const key = value.trim().toLowerCase()
  return ROLE_OPTIONS.find((option) => option.value === key)?.label ?? ROLE_STYLES[key]?.label ?? value
}

function styleLabel(value: string): string {
  const key = value.trim().toLowerCase()
  return JAM_STYLE_STYLES[key]?.label ?? value
}

function levelLabel(value: string): string {
  const key = value.trim().toLowerCase()
  return EXPERIENCE_STYLES[key]?.label ?? value
}

/** True when the engine has an official logo mark (SQUAD-INFOBAR: otherwise show initials). */
export function engineHasMark(value: string | null | undefined): boolean {
  const engine = ENGINE_MARK[engineOptionKey(value)]
  return Boolean(engine?.verified && engine.path)
}

function languageKey(value: string): string {
  const key = value.trim().toLowerCase()
  return LANGUAGE_OPTION_VALUE_ALIASES[key] ?? key
}

function toneStyle(token: string): CSSProperties {
  return {
    // Lavender fill is too pale for text on paper: use its text token (identical in dark).
    color: token === "--lavender" ? "var(--lavender-text)" : `var(${token})`,
    backgroundColor: `color-mix(in oklab, var(${token}) 18%, transparent)`,
  }
}

type TagProps = {
  kind: TagKind
  value: string | null | undefined
  size?: TagSize
  className?: string
}

/**
 * DS-29: three explicit variants instead of the showLabel / withTooltip booleans.
 * - TagIcon: the mark alone, its name in a tooltip (cards, compact rows).
 * - TagMark: the mark alone, no tooltip (menus and options that already print the name).
 * - TagLabel: the mark with its visible name (detail rows, lists).
 */
export function TagIcon(props: TagProps) {
  return <TagView {...props} display="tooltip" />
}

export function TagMark(props: TagProps) {
  return <TagView {...props} display="mark" />
}

export function TagLabel({
  wrap = false,
  ...props
}: TagProps & {
  /**
   * Pill adapts to its content and may never overflow its container: the wrapper can shrink
   * (min-w-0, max-w-full) and a long label wraps instead of being truncated.
   */
  wrap?: boolean
}) {
  return <TagView {...props} display="label" wrap={wrap} />
}

function TagView({
  kind,
  value,
  size = "sm",
  display,
  wrap = false,
  className,
}: TagProps & { display: "tooltip" | "mark" | "label"; wrap?: boolean }) {
  const showLabel = display === "label"
  const withTooltip = display === "tooltip"
  const raw = value?.trim() ?? ""
  if (!raw || raw.toLowerCase() === "all") return null

  const resolved = resolveTag(kind, raw)
  if (!resolved) return null
  const dense = size === "compact" || size === "mini"

  const mark = (
    <span className={cn("inline-flex min-w-0 items-center gap-2", wrap && "max-w-full", className)}>
      <span
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-full font-bold tabular-nums",
          resolved.shape === "wide" || (dense && resolved.shape === "neutral")
            ? dense
              ? size === "mini"
                ? "h-5 min-w-5 px-1 text-base leading-none"
                : "h-6 min-w-6 px-1.5 text-base leading-none"
              : "h-8 min-w-8 px-2 text-base leading-none"
            : resolved.shape === "gauge"
              ? dense
                ? "h-6 px-1.5"
                : "h-8 px-2"
              : PILL[size],
          resolved.shape === "neutral" && "bg-secondary text-foreground",
        )}
        style={{
          ...(resolved.tone ? toneStyle(resolved.tone) : {}),
        }}
        aria-hidden={showLabel ? true : undefined}
      >
        {resolved.node(ICON[size])}
      </span>
      {resolved.forceLabel || showLabel ? (
        <span
          className={cn(
            "text-xs font-semibold tabular-nums text-foreground",
            wrap ? "min-w-0 [overflow-wrap:anywhere]" : "min-w-0 truncate",
          )}
        >
          {resolved.label}
        </span>
      ) : null}
    </span>
  )

  if (!withTooltip || showLabel) {
    return (
      <span
        className={cn("inline-flex", wrap && "min-w-0 max-w-full")}
        role={showLabel ? undefined : "img"}
        aria-label={showLabel ? undefined : resolved.label}
      >
        {mark}
      </span>
    )
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex min-w-0 max-w-full cursor-default" tabIndex={0} aria-label={resolved.label}>
          {mark}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top">{resolved.label}</TooltipContent>
    </Tooltip>
  )
}

type ResolvedTag = {
  label: string
  node: (iconClass: string) => ReactNode
  tone?: string
  /**
   * Pill shape: neutral (spoken language ISO code), gauge (level pips), wide (short text pill
   * for programming languages). Unset: the fixed square of the size.
   */
  shape?: "neutral" | "gauge" | "wide"
  /** Full name shown beside a non-official engine mark. */
  forceLabel?: boolean
}

function resolveTag(kind: TagKind, raw: string): ResolvedTag | null {
  const key = raw.toLowerCase()

  if (kind === "role") {
    const meta = ROLE_ICON[key] ?? ROLE_ICON.other
    const Icon = meta.icon
    return {
      label: roleLabel(key),
      tone: meta.tone,
      node: (iconClass) => <Icon className={iconClass} strokeWidth={2} aria-hidden />,
    }
  }

  if (kind === "style") {
    const Icon = STYLE_ICON[key] ?? Coffee
    return {
      label: styleLabel(key),
      tone: "--role-design",
      node: (iconClass) => <Icon className={iconClass} strokeWidth={2} aria-hidden />,
    }
  }

  if (kind === "level") {
    const rank = EXPERIENCE_RANK[key] ?? 0
    if (!rank && !EXPERIENCE_STYLES[key]) return null
    return {
      label: levelLabel(key),
      shape: "gauge",
      node: () => <ExperiencePips rank={rank || 1} />,
    }
  }

  if (kind === "code") {
    const option = programmingLanguageOption(key)
    if (!option) return null
    return {
      label: option.label,
      shape: "wide",
      tone: "--lavender",
      node: () => <span className="inline-block leading-none py-0.5" aria-hidden>{option.short}</span>,
    }
  }

  if (kind === "language") {
    const canonical = languageKey(key)
    const iso = LANGUAGE_ISO[canonical]
    if (!iso && !languageOptionLabel(raw)) return null
    return {
      label: languageOptionLabel(raw) || raw,
      shape: "neutral",
      node: () => <span className="inline-block leading-none py-0.5" aria-hidden>{iso ?? canonical.slice(0, 2).toUpperCase()}</span>,
    }
  }

  const engineKey = engineOptionKey(raw)
  const engine = ENGINE_MARK[engineKey]
  const label = engineOptionLabel(raw) || raw
  const toneToken = ENGINE_TONE_TOKEN[engineKey] ?? (engineKey ? "--engine-custom" : undefined)
  if (engine?.verified && engine.path) {
    return {
      label,
      tone: toneToken,
      node: (iconClass) => (
        <svg viewBox="0 0 24 24" className={iconClass} aria-hidden>
          <path d={engine.path} fill="currentColor" fillRule={engine.evenOdd ? "evenodd" : "nonzero"} />
        </svg>
      ),
    }
  }

  return {
    label,
    tone: toneToken ?? "--engine-custom",
    forceLabel: true,
    node: (iconClass) => <Cpu className={iconClass} strokeWidth={2} aria-hidden />,
  }
}

function ExperiencePips({ rank }: { rank: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 px-1" aria-hidden>
      {Array.from({ length: 6 }, (_, index) => (
        <span
          key={index}
          className={cn("size-1.5 rounded-full", index < rank ? "bg-teal" : "bg-muted-foreground/25")}
        />
      ))}
    </span>
  )
}

export type TagIconItem = {
  kind: TagKind
  value: string
  key?: string
}

/** Icon row with a +N overflow popover that lists the rest in text. */
export function TagIconRow({
  items,
  max = 3,
  size = "sm",
  className,
}: {
  items: TagIconItem[]
  max?: number
  size?: TagSize
  className?: string
}) {
  const visible = items.slice(0, max)
  const hidden = items.slice(max)
  if (items.length === 0) return null

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {visible.map((item, index) => (
        <TagIcon key={item.key ?? `${item.kind}-${item.value}-${index}`} kind={item.kind} value={item.value} size={size} />
      ))}
      {hidden.length > 0 ? (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                "relative inline-flex items-center rounded-full bg-muted px-2 font-semibold text-muted-foreground",
                size === "compact"
                  ? "relative z-10 -my-2.5 inline-flex min-h-11 min-w-11 items-center justify-center px-3 text-base leading-none"
                  : "h-8 text-base",
              )}
              aria-label={`${hidden.length} more`}
            >
              +{hidden.length}
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-56 rounded-xl p-2">
            <ul className="flex flex-col gap-1">
              {hidden.map((item, index) => (
                <li key={item.key ?? `${item.value}-${index}`}>
                  <TagLabel kind={item.kind} value={item.value} size="xs" />
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  )
}

/** Filter menu row: icon plus the existing text label. */
export function TagFilterChoice({
  kind,
  value,
  label,
}: {
  kind: TagKind
  value: string
  label: string
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <TagMark kind={kind} value={value} size="xs" />
      <span className="truncate">{label}</span>
    </span>
  )
}
