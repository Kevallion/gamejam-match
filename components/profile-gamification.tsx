"use client"

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { AppIcon } from "@/components/ui/app-icon"
import { ICON } from "@/lib/icons"
import { BadgeMedallion, type BadgeRarity } from "@/components/badge-medallion"
import { Card, CardContent } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Progress } from "@/components/ui/progress"
import { supabase } from "@/lib/supabase"
import {
  badgeProgressLine,
  type BadgeProgressLine,
  type BadgeProgressSnapshot,
} from "@/lib/gamification-badge-progress"
import { useIsMobile } from "@/hooks/use-mobile"
import { cn } from "@/lib/utils"

export type { BadgeRarity }

export type BadgeCatalogMeta = {
  label: string
  blurb: string
  rarity: BadgeRarity
  /** Card when unlocked */
  unlocked: string
  /** Card when locked */
  locked: string
  /** Shown instead of the generic “keep jamming” line when locked */
  lockedHint?: string
}

const RARITY_RANK: Record<BadgeRarity, number> = {
  common: 1,
  uncommon: 2,
  rare: 3,
  special: 4,
  epic: 5,
}

const RARITY_LABEL: Record<BadgeRarity, string> = {
  common: "Common",
  uncommon: "Uncommon",
  rare: "Rare",
  epic: "Epic",
  special: "Special",
}

function formatUnlocked(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

/** Ordered catalog: known badges + copy/styling. Extend when adding new badge_id values in the backend. */
export const BADGE_DICTIONARY: Record<string, BadgeCatalogMeta> = {
  founder: {
    label: "Founder",
    rarity: "uncommon",
    blurb: "Created your first squad listing.",
    unlocked:
      "border-lavender bg-card shadow-[3px_3px_0_0_var(--neo-shadow)]",
    locked: "border-border/40 bg-muted/20",
  },
  captain: {
    label: "Captain",
    rarity: "rare",
    blurb: "Filled every open role on your squad listing.",
    unlocked:
      "border-lavender bg-card shadow-[3px_3px_0_0_var(--neo-shadow)]",
    locked: "border-border/40 bg-muted/20",
  },
  team_player: {
    label: "Team Player",
    rarity: "common",
    blurb: "Joined a squad on GameJamCrew.",
    unlocked:
      "border-teal bg-card shadow-[3px_3px_0_0_var(--neo-shadow)]",
    locked: "border-border/40 bg-muted/20",
  },
  early_bird: {
    label: "Early Bird",
    rarity: "common",
    blurb: "Completed your jammer onboarding.",
    unlocked:
      "border-pink bg-card shadow-[3px_3px_0_0_var(--neo-shadow)]",
    locked: "border-border/40 bg-muted/20",
  },
  stalwart: {
    label: "Stalwart",
    rarity: "uncommon",
    blurb: "Logged in 5 days in a row.",
    unlocked:
      "border-teal bg-card shadow-[3px_3px_0_0_var(--neo-shadow)]",
    locked: "border-border/40 bg-muted/20",
  },
  recruiter: {
    label: "Recruiter",
    rarity: "rare",
    blurb: "Sent 5 squad invitations to other jammers.",
    unlocked:
      "border-pink bg-card shadow-[3px_3px_0_0_var(--neo-shadow)]",
    locked: "border-border/40 bg-muted/20",
  },
  multi_tool: {
    label: "Multi-Tool",
    rarity: "rare",
    blurb: "Joined squads in 3 different role slots.",
    unlocked:
      "border-teal bg-card shadow-[3px_3px_0_0_var(--neo-shadow)]",
    locked: "border-border/40 bg-muted/20",
  },
  jam_champion: {
    label: "Jam Champion",
    rarity: "epic",
    blurb: "Claimed jam completion rewards on a squad you own.",
    unlocked:
      "border-foreground bg-card shadow-[3px_3px_0_0_var(--neo-shadow)]",
    locked: "border-border/40 bg-muted/20",
  },
  supporter: {
    label: "Supporter",
    rarity: "special",
    blurb: "Awarded to our Buy Me a Coffee supporters.",
    lockedHint: "Unlock by supporting the project on Buy Me a Coffee (use the email on your account).",
    unlocked:
      "border-foreground bg-card shadow-[3px_3px_0_0_var(--neo-shadow)]",
    locked: "border-border/40 bg-muted/20",
  },
  golden_heart: {
    label: "Golden Heart",
    rarity: "special",
    blurb: "Verified supporter — thank you for backing the community.",
    unlocked:
      "border-pink bg-card shadow-[3px_3px_0_0_var(--neo-shadow)]",
    locked: "border-border/40 bg-muted/20",
  },
}

/** Display order for the badge grid */
export const ALL_BADGE_IDS: (keyof typeof BADGE_DICTIONARY)[] = [
  "founder",
  "captain",
  "team_player",
  "early_bird",
  "supporter",
  "golden_heart",
  "stalwart",
  "recruiter",
  "multi_tool",
  "jam_champion",
]

export type AchievementBadgesProps = {
  userId: string
  className?: string
  /**
   * DS-3a: badge progress of the signed-in user (gamification snapshot). The private
   * counters are not read here (not readable since S7).
   */
  progress: BadgeProgressSnapshot | null
}

export type PublicProfileBadgesProps = {
  userId: string
  className?: string
}

type BadgeRow = { badge_id: string; earned_at: string }

type BadgeGridProps = {
  sortedBadgeIds: (keyof typeof BADGE_DICTIONARY)[]
  earnedIds: Set<string>
  badges: BadgeRow[]
  unlockedOnly?: boolean
  progressCtx?: BadgeProgressSnapshot | null
  onSelectBadge?: (badgeId: keyof typeof BADGE_DICTIONARY) => void
}

function isRecentlyUnlocked(earnedAt: string | undefined, withinDays = 7): boolean {
  if (!earnedAt) return false
  const t = new Date(earnedAt).getTime()
  if (!Number.isFinite(t)) return false
  return Date.now() - t <= withinDays * 24 * 60 * 60 * 1000
}

function RarityPill({ rarity, muted = false }: { rarity: BadgeRarity; muted?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold",
        muted
          ? "border-border/40 bg-muted/30 text-muted-foreground"
          : "border-border/50 bg-secondary/60 text-muted-foreground",
      )}
    >
      {RARITY_LABEL[rarity]}
    </span>
  )
}

function BadgeProgressRing({
  percent,
  children,
}: {
  percent: number
  children: ReactNode
}) {
  const clamped = Math.min(100, Math.max(0, percent))
  const radius = 22
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (clamped / 100) * circumference

  return (
    <span className="relative inline-flex size-14 shrink-0 items-center justify-center">
      <svg className="absolute inset-0 size-full -rotate-90" viewBox="0 0 56 56" aria-hidden>
        <circle
          cx="28"
          cy="28"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="text-border/50"
        />
        <circle
          cx="28"
          cy="28"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="text-teal transition-[stroke-dashoffset] duration-200"
        />
      </svg>
      <span className="relative z-(--z-raised) flex items-center justify-center">{children}</span>
    </span>
  )
}

function GamificationBadgeGrid({
  sortedBadgeIds,
  earnedIds,
  badges,
  unlockedOnly = false,
  progressCtx = null,
  onSelectBadge,
}: BadgeGridProps) {
  const visibleBadgeIds = unlockedOnly
    ? sortedBadgeIds.filter((badgeId) => earnedIds.has(badgeId))
    : sortedBadgeIds

  return (
    <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
      {visibleBadgeIds.map((badgeId) => {
        const meta = BADGE_DICTIONARY[badgeId]
        if (!meta) return null
        const unlocked = earnedIds.has(badgeId)
        const earned = badges.find((b) => b.badge_id === badgeId)
        const progress =
          progressCtx && onSelectBadge
            ? badgeProgressLine(badgeId, progressCtx, unlocked)
            : null
        const Wrapper = onSelectBadge ? "button" : "div"
        return (
          <Wrapper
            key={badgeId}
            type={onSelectBadge ? "button" : undefined}
            onClick={onSelectBadge ? () => onSelectBadge(badgeId) : undefined}
            className={cn(
              "relative flex min-w-0 flex-col gap-1 rounded-2xl border p-4 text-left transition-colors duration-200 motion-reduce:transition-none",
              unlocked ? meta.unlocked : meta.locked,
              !unlocked && "border-dashed opacity-[0.72] saturate-[0.9]",
              onSelectBadge && "card-interactive cursor-pointer hover:ring-2 hover:ring-primary/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
            )}
          >
            <div className="flex min-w-0 items-center gap-2">
              <BadgeMedallion badgeId={badgeId} rarity={meta.rarity} size="lg" locked={!unlocked} />
              <span
                className={cn(
                  "min-w-0 break-words text-balance font-bold leading-tight",
                  unlocked ? "text-foreground" : "text-foreground/85",
                )}
              >
                {meta.label}
              </span>
            </div>
            <p className="text-xs leading-snug text-muted-foreground">{meta.blurb}</p>
            {!unlocked ? (
              <p
                className={cn(
                  "mt-1 text-xs text-muted-foreground",
                  progress ? "font-semibold text-foreground/80" : "font-medium",
                )}
              >
                {progress?.label ?? meta.lockedHint ?? "Locked — keep jamming to unlock"}
              </p>
            ) : earned?.earned_at ? (
              <p className="mt-auto pt-1 text-xs text-muted-foreground/80">
                Unlocked {formatUnlocked(earned.earned_at)}
              </p>
            ) : null}
          </Wrapper>
        )
      })}
    </div>
  )
}

function AchievementsBadgesSections({
  earnedIds,
  badges,
  progressCtx,
  onSelectBadge,
}: {
  earnedIds: Set<string>
  badges: BadgeRow[]
  progressCtx: BadgeProgressSnapshot | null
  onSelectBadge: (badgeId: keyof typeof BADGE_DICTIONARY) => void
}) {
  const unlockedIds = ALL_BADGE_IDS.filter((id) => earnedIds.has(id))
  const inProgress = ALL_BADGE_IDS.map((badgeId) => {
    if (earnedIds.has(badgeId) || !progressCtx) return null
    const progress = badgeProgressLine(badgeId, progressCtx, false)
    if (!progress || progress.current <= 0) return null
    const percent =
      progress.target > 0 ? Math.min(100, Math.round((progress.current / progress.target) * 100)) : 0
    return { badgeId, progress, percent }
  })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .sort((a, b) => b.percent - a.percent || b.progress.current - a.progress.current)

  const inProgressIds = new Set(inProgress.map((row) => row.badgeId))
  const stillLocked = ALL_BADGE_IDS.filter(
    (id) => !earnedIds.has(id) && !inProgressIds.has(id),
  )

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-sm font-bold text-foreground">Unlocked · {unlockedIds.length}</h2>
          <p className="text-xs text-muted-foreground">Tap a badge for details</p>
        </div>
        {unlockedIds.length === 0 ? (
          <p className="text-sm text-muted-foreground">No badges unlocked yet — keep jamming.</p>
        ) : (
          <div className="grid min-w-0 grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-4">
            {unlockedIds.map((badgeId) => {
              const meta = BADGE_DICTIONARY[badgeId]
              if (!meta) return null
              const earned = badges.find((b) => b.badge_id === badgeId)
              const isNew = isRecentlyUnlocked(earned?.earned_at)
              return (
                <button
                  key={badgeId}
                  type="button"
                  onClick={() => onSelectBadge(badgeId)}
                  className="card-interactive relative flex min-w-0 flex-col items-center gap-2 rounded-2xl border border-border/50 bg-card p-3 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  {isNew ? (
                    <span className="absolute right-2 top-2 rounded-md bg-teal px-2 py-0.5 text-base font-bold text-teal-foreground">
                      New
                    </span>
                  ) : null}
                  <BadgeMedallion badgeId={badgeId} rarity={meta.rarity} size="md" />
                  <span className="w-full text-balance break-words text-xs font-bold leading-tight text-foreground sm:text-sm">
                    {meta.label}
                  </span>
                  <RarityPill rarity={meta.rarity} />
                  {earned?.earned_at ? (
                    <span className="text-base text-muted-foreground">
                      {formatUnlocked(earned.earned_at)}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        )}
      </section>

      {inProgress.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-foreground">In progress · {inProgress.length}</h2>
          <ul className="space-y-2">
            {inProgress.map(({ badgeId, progress, percent }) => {
              const meta = BADGE_DICTIONARY[badgeId]
              if (!meta) return null
              return (
                <li key={badgeId}>
                  <button
                    type="button"
                    onClick={() => onSelectBadge(badgeId)}
                    className="card-interactive flex w-full min-w-0 items-center gap-3 rounded-2xl border border-border/50 bg-card p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  >
                    <BadgeProgressRing percent={percent}>
                      <BadgeMedallion badgeId={badgeId} rarity={meta.rarity} size="sm" locked />
                    </BadgeProgressRing>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-balance break-words text-foreground">
                          {meta.label}
                        </span>
                        <RarityPill rarity={meta.rarity} />
                      </div>
                      <p className="break-words text-base leading-snug text-muted-foreground">
                        {meta.blurb}
                      </p>
                      <p className="text-base font-semibold text-teal">
                        {progress.label}{" "}
                        <span className="tabular-nums text-foreground/80">· {percent}%</span>
                      </p>
                    </div>
                    <AppIcon icon={ICON.navRight} size="sm" tone="muted" />
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      {stillLocked.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-foreground">Still locked · {stillLocked.length}</h2>
          <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-4">
            {stillLocked.map((badgeId) => {
              const meta = BADGE_DICTIONARY[badgeId]
              if (!meta) return null
              return (
                <button
                  key={badgeId}
                  type="button"
                  onClick={() => onSelectBadge(badgeId)}
                  className="card-interactive flex min-w-0 flex-col items-center gap-2 rounded-2xl border border-dashed border-border/40 bg-muted/10 p-3 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:gap-2 sm:p-3"
                >
                  <BadgeMedallion badgeId={badgeId} rarity={meta.rarity} size="md" locked />
                  <span className="w-full text-balance break-words text-xs font-bold leading-tight text-muted-foreground sm:text-sm">
                    {meta.label}
                  </span>
                  <RarityPill rarity={meta.rarity} muted />
                  <p className="w-full whitespace-normal break-words text-base leading-snug text-muted-foreground">
                    {meta.lockedHint ?? meta.blurb}
                  </p>
                </button>
              )
            })}
          </div>
        </section>
      ) : null}
    </div>
  )
}

export function getClosestBadgeProgress(
  progressCtx: BadgeProgressSnapshot | null,
  earnedIds: Set<string>,
): {
  badgeId: keyof typeof BADGE_DICTIONARY
  meta: BadgeCatalogMeta
  progress: BadgeProgressLine
  percent: number
} | null {
  if (!progressCtx) return null
  const rows = ALL_BADGE_IDS.map((badgeId) => {
    if (earnedIds.has(badgeId)) return null
    const progress = badgeProgressLine(badgeId, progressCtx, false)
    if (!progress || progress.current <= 0) return null
    const percent =
      progress.target > 0 ? Math.min(100, Math.round((progress.current / progress.target) * 100)) : 0
    const meta = BADGE_DICTIONARY[badgeId]
    if (!meta) return null
    return { badgeId, meta, progress, percent }
  })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .sort((a, b) => b.percent - a.percent || b.progress.current - a.progress.current)

  return rows[0] ?? null
}

function BadgeDetailBody({
  badgeId,
  meta,
  unlocked,
  earnedAt,
  progress,
}: {
  badgeId: string
  meta: BadgeCatalogMeta
  unlocked: boolean
  earnedAt?: string
  progress: BadgeProgressLine | null
}) {
  const percent =
    progress && progress.target > 0
      ? Math.min(100, Math.round((progress.current / progress.target) * 100))
      : null

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <BadgeMedallion badgeId={badgeId} rarity={meta.rarity} size="lg" locked={!unlocked} />
        <div className="min-w-0">
          <p className="text-lg font-bold text-foreground">{meta.label}</p>
          <p className="text-xs font-semibold text-muted-foreground">
            {RARITY_LABEL[meta.rarity]}
          </p>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{meta.blurb}</p>
      {!unlocked ? (
        <div className="space-y-2 rounded-xl border border-border/50 bg-muted/25 p-3">
          <p className="text-xs font-semibold text-muted-foreground">How to unlock</p>
          <p className="text-sm text-foreground/90">
            {meta.lockedHint ?? "Keep collaborating on GameJamCrew to earn this badge."}
          </p>
          {progress ? (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                <span>Progress</span>
                <span className="tabular-nums text-muted-foreground">{progress.label}</span>
              </div>
              <Progress value={percent ?? 0} aria-label="Badge progress" className="h-2 bg-muted/80" />
            </div>
          ) : null}
        </div>
      ) : earnedAt ? (
        <p className="text-sm text-muted-foreground">
          Earned on <span className="font-semibold text-foreground">{formatUnlocked(earnedAt)}</span>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Unlocked</p>
      )}
    </div>
  )
}

function BadgeDetailResponsive({
  open,
  onOpenChange,
  badgeId,
  meta,
  unlocked,
  earnedAt,
  progress,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  badgeId: string
  meta: BadgeCatalogMeta
  unlocked: boolean
  earnedAt?: string
  progress: BadgeProgressLine | null
}) {
  const isMobile = useIsMobile()

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className="rounded-t-3xl border-border/40 bg-card">
          <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-border/60" aria-hidden />
          <DrawerHeader className="text-left">
            <DrawerTitle>{meta.label}</DrawerTitle>
            <DrawerDescription className="sr-only">Badge details and progress</DrawerDescription>
          </DrawerHeader>
          <div className="px-4 pb-2">
            <BadgeDetailBody
              badgeId={badgeId}
              meta={meta}
              unlocked={unlocked}
              earnedAt={earnedAt}
              progress={progress}
            />
          </div>
          <DrawerFooter className="pb-8">
            <DrawerClose asChild>
              <Button variant="outline" className="w-full rounded-xl">
                Close
              </Button>
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-2xl border-border/50 bg-card">
        <DialogHeader>
          <DialogTitle>{meta.label}</DialogTitle>
          <DialogDescription className="sr-only">Badge details and progress</DialogDescription>
        </DialogHeader>
        <BadgeDetailBody
          badgeId={badgeId}
          meta={meta}
          unlocked={unlocked}
          earnedAt={earnedAt}
          progress={progress}
        />
      </DialogContent>
    </Dialog>
  )
}

function CompactBadgeRow({ badges }: { badges: BadgeRow[] }) {
  const ranked = badges
    .map((badge) => ({ badge, meta: BADGE_DICTIONARY[badge.badge_id] }))
    .filter((entry): entry is { badge: BadgeRow; meta: BadgeCatalogMeta } => Boolean(entry.meta))
    .sort((a, b) => {
      const byRarity = RARITY_RANK[b.meta.rarity] - RARITY_RANK[a.meta.rarity]
      if (byRarity !== 0) return byRarity
      return new Date(b.badge.earned_at).getTime() - new Date(a.badge.earned_at).getTime()
    })

  if (ranked.length === 0) return null

  const top = ranked.slice(0, 3)
  const extra = ranked.length - top.length
  const earnedIds = new Set(ranked.map((entry) => entry.badge.badge_id))

  return (
    <Dialog>
      <div className="flex flex-wrap items-center gap-2">
        {top.map(({ badge, meta }) => {
          return (
            <Tooltip key={badge.badge_id}>
              <TooltipTrigger asChild>
                <DialogTrigger asChild>
                  <button
                    type="button"
                    className="rounded-full transition-transform hover:-translate-y-0.5 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                    aria-label={`${meta.label}, ${RARITY_LABEL[meta.rarity]}`}
                  >
                    <BadgeMedallion badgeId={badge.badge_id} rarity={meta.rarity} />
                  </button>
                </DialogTrigger>
              </TooltipTrigger>
              <TooltipContent className="max-w-56 space-y-1 text-left">
                <p className="font-semibold">{meta.label}</p>
                <p>{meta.blurb}</p>
                <p>Unlocked {formatUnlocked(badge.earned_at)}</p>
                <p>{RARITY_LABEL[meta.rarity]}</p>
              </TooltipContent>
            </Tooltip>
          )
        })}
        {extra > 0 ? (
          <DialogTrigger asChild>
            <button
              type="button"
              className="inline-flex h-9 items-center rounded-full bg-muted px-3 text-xs font-bold text-muted-foreground"
              aria-label={`Show ${extra} more badges`}
            >
              +{extra}
            </button>
          </DialogTrigger>
        ) : null}
      </div>
      <DialogContent className="max-w-lg rounded-2xl">
        <DialogHeader>
          <DialogTitle>Badges</DialogTitle>
          <DialogDescription className="sr-only">
            All unlocked badges for this jammer.
          </DialogDescription>
        </DialogHeader>
        <GamificationBadgeGrid
          sortedBadgeIds={ranked.map((entry) => entry.badge.badge_id)}
          earnedIds={earnedIds}
          badges={ranked.map((entry) => entry.badge)}
          unlockedOnly
        />
      </DialogContent>
    </Dialog>
  )
}

/** Loads the earned badge rows of a jammer (public table). */
function useEarnedBadges(userId: string) {
  const [badges, setBadges] = useState<BadgeRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!userId) return
    setLoading(true)
    setError(null)
    try {
      const badgesRes = await supabase.from("user_badges").select("badge_id, earned_at").eq("user_id", userId)
      if (badgesRes.error) {
        setError(badgesRes.error.message)
        setBadges([])
      } else {
        setBadges((badgesRes.data ?? []) as BadgeRow[])
      }
    } catch {
      setError("Could not load gamification data.")
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    void load()
  }, [load])

  return { badges, loading, error }
}

/**
 * DS-29: explicit variant for the public profile (was `badgesOnly unlockedOnly compact`):
 * top unlocked medallions, +N opens the full list.
 */
export function PublicProfileBadges({ userId, className }: PublicProfileBadgesProps) {
  const { badges, loading, error } = useEarnedBadges(userId)

  if (loading) {
    return (
      <div className={cn("flex gap-2", className)} aria-hidden>
        {[1, 2, 3].map((item) => (
          <div key={item} className="size-9 animate-pulse rounded-full bg-muted" />
        ))}
      </div>
    )
  }
  if (error) return <p className={cn("text-xs text-destructive", className)}>{error}</p>
  return (
    <div className={className}>
      <CompactBadgeRow badges={badges} />
    </div>
  )
}

/**
 * DS-29: explicit variant for the Achievements tab (was `badgesOnly`): every badge by
 * section, with its progress and a detail sheet.
 */
export function AchievementBadges({ userId, className, progress }: AchievementBadgesProps) {
  const { badges, loading, error } = useEarnedBadges(userId)
  const [selectedBadgeId, setSelectedBadgeId] = useState<keyof typeof BADGE_DICTIONARY | null>(null)
  const [badgeDetailOpen, setBadgeDetailOpen] = useState(false)

  const earnedIds = useMemo(() => new Set(badges.map((b) => b.badge_id)), [badges])

  if (loading) {
    return (
      <Card
        className={cn(
          "overflow-hidden border-border/60 bg-card shadow-[3px_3px_0_0_var(--neo-shadow)]",
          className,
        )}
      >
        <CardContent className="p-6">
          <div className="animate-pulse space-y-4">
            <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-24 rounded-2xl bg-muted" />
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    )
  }

  const openBadgeDetail = (badgeId: keyof typeof BADGE_DICTIONARY) => {
    setSelectedBadgeId(badgeId)
    setBadgeDetailOpen(true)
  }

  const selectedMeta = selectedBadgeId ? BADGE_DICTIONARY[selectedBadgeId] : null
  const selectedEarned = selectedBadgeId
    ? badges.find((row) => row.badge_id === selectedBadgeId)
    : undefined
  const selectedUnlocked = selectedBadgeId ? earnedIds.has(selectedBadgeId) : false
  const selectedProgress =
    selectedBadgeId && progress
      ? badgeProgressLine(selectedBadgeId, progress, selectedUnlocked)
      : null

  return (
    <>
      <div className={cn("min-w-0", className)}>
        {error ? <p className="mb-3 text-xs text-destructive">{error}</p> : null}
        <AchievementsBadgesSections
          earnedIds={earnedIds}
          badges={badges}
          progressCtx={progress}
          onSelectBadge={openBadgeDetail}
        />
      </div>
      {selectedBadgeId && selectedMeta ? (
        <BadgeDetailResponsive
          open={badgeDetailOpen}
          onOpenChange={setBadgeDetailOpen}
          badgeId={selectedBadgeId}
          meta={selectedMeta}
          unlocked={selectedUnlocked}
          earnedAt={selectedEarned?.earned_at}
          progress={selectedProgress}
        />
      ) : null}
    </>
  )
}
