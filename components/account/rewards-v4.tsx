"use client"

import { useCallback, useEffect, useMemo, useState, useTransition } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { getMyGamificationSnapshot, updateCurrentTitle } from "@/app/actions/gamification-actions"
import type { GamificationSnapshot } from "@/lib/gamification-snapshot"
import { ALL_BADGE_IDS, BADGE_DICTIONARY, getClosestBadgeProgress } from "@/components/profile-gamification"
import { badgeProgressLine } from "@/lib/gamification-badge-progress"
import { TITLE_CATALOG, isTitleUnlocked } from "@/lib/gamification-titles-catalog"
import { StickyPageTabs, stickyPagePanelId, stickyPageTabId } from "@/components/app-shell/sticky-page-tabs"
import { PagerA } from "@/components/ui/pager-a"
import { usePaged } from "@/components/explore/use-paged"
import { AppIcon } from "@/components/ui/app-icon"
import { ICON } from "@/lib/icons"
import { cn } from "@/lib/utils"
import {
  ACC_BTN,
  ACC_BTN_PRIMARY,
  ACC_TABS_CLASS,
  AccountCard,
  AccountPageHead,
  AccountSkeleton,
  AccountState,
  useViewParam,
} from "@/components/account/account-v4"

/** INT-5: Rewards v4 — tabs Level / Badges / Titles, lists capped with pager A. */

const VIEWS = ["level", "badges", "titles"] as const
type View = (typeof VIEWS)[number]
const PREFIX = "rewards"
const fmt = (n: number) => n.toLocaleString("en-US")

export type RewardsV4Props = {
  userId: string
  snapshot: GamificationSnapshot | null
  onDataChanged?: () => void
}

export function RewardsV4({ userId, snapshot, onDataChanged }: RewardsV4Props) {
  const [view, setView] = useViewParam(VIEWS, "level")
  const [own, setOwn] = useState<GamificationSnapshot | null>(null)
  const [state, setState] = useState<"idle" | "loading" | "error">(snapshot ? "idle" : "loading")
  const data = own ?? snapshot

  const load = useCallback(async () => {
    if (!userId) return
    setState("loading")
    try {
      const res = await getMyGamificationSnapshot()
      if (res.ok) {
        setOwn(res.snapshot)
        setState("idle")
      } else setState("error")
    } catch {
      setState("error")
    }
  }, [userId])

  const hasSnapshot = snapshot != null
  useEffect(() => {
    if (hasSnapshot || !userId) return
    let cancelled = false
    getMyGamificationSnapshot()
      .then((res) => {
        if (cancelled) return
        if (res.ok) {
          setOwn(res.snapshot)
          setState("idle")
        } else setState("error")
      })
      .catch(() => {
        if (!cancelled) setState("error")
      })
    return () => {
      cancelled = true
    }
  }, [hasSnapshot, userId])

  const earned = useMemo(() => new Set(data?.earnedBadgeIds ?? []), [data])
  const badgesEarned = ALL_BADGE_IDS.filter((id) => earned.has(id)).length
  const titlesOwned = data ? TITLE_CATALOG.filter((t) => isTitleUnlocked(data.unlockedTitles, t.title)).length : 0

  const refresh = () => {
    void load()
    onDataChanged?.()
  }

  const tabs = [
    { id: "level" as const, label: "Level" },
    { id: "badges" as const, label: `Badges ${badgesEarned}/${ALL_BADGE_IDS.length}` },
    { id: "titles" as const, label: `Titles ${titlesOwned}/${TITLE_CATALOG.length}` },
  ]
  const panel = (t: View) => ({
    role: "tabpanel" as const,
    id: stickyPagePanelId(PREFIX, t),
    "aria-labelledby": stickyPageTabId(PREFIX, t),
    hidden: view !== t,
  })

  const nothingYet = data ? data.xp === 0 && badgesEarned === 0 && titlesOwned <= 1 : false

  return (
    <div className="mx-auto min-w-0 max-w-7xl">
      <AccountPageHead title="Rewards" sub="Your level, badges and titles." />
      {state === "error" && !data ? (
        <AccountState
          kind="error"
          title="Rewards unavailable"
          actions={
            <button type="button" className={ACC_BTN_PRIMARY} onClick={() => void load()}>
              Try again
            </button>
          }
        >
          We could not load your rewards. Check your connection and try again.
        </AccountState>
      ) : !data ? (
        <AccountSkeleton rows={3} label="Loading rewards" />
      ) : (
        <>
          {nothingYet ? (
            <AccountState
              kind="empty"
              title="No rewards yet"
              className="mb-6"
              actions={
                <Link href="/teams" className={ACC_BTN_PRIMARY}>
                  Find a squad
                </Link>
              }
            >
              Join a squad, post your availability or finish a jam to earn XP, badges and titles.
            </AccountState>
          ) : null}
          <StickyPageTabs tabs={tabs} value={view} onChange={setView} label="Rewards sections" idPrefix={PREFIX} className={ACC_TABS_CLASS} />
          <div {...panel("level")}>
            <LevelPanel data={data} earned={earned} onShowBadges={() => setView("badges")} onShowTitles={() => setView("titles")} />
          </div>
          <div {...panel("badges")}>
            <BadgesPanel data={data} earned={earned} />
          </div>
          <div {...panel("titles")}>
            <TitlesPanel data={data} onUpdated={refresh} />
          </div>
        </>
      )}
    </div>
  )
}

function Meter({ percent, label }: { percent: number; label: string }) {
  return (
    <div className="h-3 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={label}>
      <div className="h-full rounded-full bg-teal" style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
    </div>
  )
}

function LevelPanel({
  data,
  earned,
  onShowBadges,
  onShowTitles,
}: {
  data: GamificationSnapshot
  earned: Set<string>
  onShowBadges: () => void
  onShowTitles: () => void
}) {
  const next = getClosestBadgeProgress(data.badgeProgress, earned)
  return (
    <div className="grid min-w-0 gap-6 min-[901px]:grid-cols-12 min-[901px]:items-start">
      <div className="flex min-w-0 flex-col gap-6 min-[901px]:col-span-8">
        <AccountCard title={`${data.currentTitle} · Level ${data.level}`} headingId="rewards-level">
          <p className="text-base font-bold text-foreground">
            {fmt(data.xpInLevel)} / {fmt(data.levelSpan)} XP
          </p>
          <Meter percent={data.progressPercent} label={`${data.progressPercent}% of level ${data.level}`} />
          <p className="text-base text-muted-foreground">
            {fmt(data.xpToNextLevel)} XP to Level {data.level + 1}
            {data.nextLevelTitle ? ` · Level ${data.nextLevelTitle.level} unlocks the “${data.nextLevelTitle.title}” title` : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ACC_BTN} onClick={onShowTitles}>
              Change title
            </button>
          </div>
        </AccountCard>
        {next ? (
          <AccountCard title="Next badge" headingId="rewards-next">
            <p className="text-lg font-extrabold text-foreground">{next.meta.label}</p>
            <p className="text-base text-muted-foreground">{next.meta.lockedHint ?? next.meta.blurb}</p>
            <Meter percent={next.percent} label={`${next.progress.current} of ${next.progress.target}`} />
            <p className="text-base text-muted-foreground">{next.progress.label}</p>
            <div>
              <button type="button" className={ACC_BTN} onClick={onShowBadges}>
                See all badges
              </button>
            </div>
          </AccountCard>
        ) : null}
      </div>
      <AccountCard as="aside" title="Your stats" headingId="rewards-stats" className="min-[901px]:col-span-4">
        <dl className="flex min-w-0 flex-col gap-2 text-base">
          {[
            { k: "Total XP", v: fmt(data.xp) },
            ...(data.privateStatsAvailable ? [{ k: "Daily streak", v: `${data.dailyStreak} day${data.dailyStreak === 1 ? "" : "s"}` }] : []),
            { k: "Kudos received", v: fmt(data.kudosReceived) },
            ...(data.privateStatsAvailable ? [{ k: "Invites sent", v: fmt(data.invitesSent) }] : []),
            { k: "Badges", v: `${ALL_BADGE_IDS.filter((id) => earned.has(id)).length} of ${ALL_BADGE_IDS.length}` },
          ].map((r) => (
            <div key={r.k} className="flex min-w-0 items-center justify-between gap-4">
              <dt className="font-bold text-muted-foreground">{r.k}</dt>
              <dd className="font-extrabold text-foreground">{r.v}</dd>
            </div>
          ))}
        </dl>
      </AccountCard>
    </div>
  )
}

function BadgesPanel({ data, earned }: { data: GamificationSnapshot; earned: Set<string> }) {
  // Earned first, then the closest to unlock.
  const rows = useMemo(() => {
    return ALL_BADGE_IDS.map((id) => {
      const unlocked = earned.has(id)
      const progress = badgeProgressLine(id, data.badgeProgress, unlocked)
      const percent = progress && progress.target > 0 ? Math.round((progress.current / progress.target) * 100) : 0
      return { id, meta: BADGE_DICTIONARY[id], unlocked, progress, percent }
    }).sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || b.percent - a.percent)
  }, [data, earned])
  const paged = usePaged(rows, 6, 4)
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ul className="grid min-w-0 gap-3 min-[901px]:grid-cols-2" aria-label="Badges">
        {paged.slice.map((b) => (
          <li
            key={b.id}
            className={cn(
              "flex min-w-0 items-start gap-3 rounded-2xl border bg-card p-4",
              b.unlocked ? "border-lavender" : "border-border",
            )}
          >
            <AppIcon icon={b.unlocked ? ICON.achievement : ICON.locked} size="md" tone={b.unlocked ? "lavender" : "muted"} />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-base font-extrabold text-foreground">
                {b.meta?.label ?? b.id}
                <span className={cn("text-base font-bold", b.unlocked ? "text-success" : "text-muted-foreground")}>
                  {b.unlocked ? "Earned" : "Locked"}
                </span>
              </p>
              <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">{b.unlocked ? b.meta?.blurb : (b.meta?.lockedHint ?? b.meta?.blurb)}</p>
              {!b.unlocked && b.progress ? (
                <>
                  <Meter percent={b.percent} label={`${b.progress.current} of ${b.progress.target}`} />
                  <p className="text-base text-muted-foreground">{b.progress.label}</p>
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {paged.pageCount > 1 ? <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="Badges" /> : null}
    </div>
  )
}

function TitlesPanel({ data, onUpdated }: { data: GamificationSnapshot; onUpdated: () => void }) {
  const [equippedNow, setEquipped] = useState<string | null>(null)
  const equipped = equippedNow ?? data.currentTitle
  const [pending, startTransition] = useTransition()
  const [filter, setFilter] = useState<"owned" | "locked">("owned")
  const owned = TITLE_CATALOG.filter((t) => isTitleUnlocked(data.unlockedTitles, t.title))
  const locked = TITLE_CATALOG.filter((t) => !isTitleUnlocked(data.unlockedTitles, t.title))
  const list = filter === "owned" ? owned : locked
  const paged = usePaged(list, 6, 4, filter)

  const equip = (title: string) => {
    if (pending || title === equipped) return
    startTransition(async () => {
      const res = await updateCurrentTitle(title)
      if (!res.ok) {
        toast.error("Could not update title", { description: res.error })
        return
      }
      setEquipped(title)
      toast.success("Title equipped", { description: title })
      onUpdated()
    })
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div role="group" aria-label="Show titles" className="flex flex-wrap gap-2">
        {(
          [
            ["owned", `Owned · ${owned.length}`],
            ["locked", `Locked · ${locked.length}`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
            className={cn(ACC_BTN, filter === id && "border-teal bg-teal/10")}
          >
            {label}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <AccountState kind="empty" title={filter === "owned" ? "No titles yet" : "Every title unlocked"}>
          {filter === "owned" ? "Titles unlock as you level up and jam with squads." : "You own every title there is."}
        </AccountState>
      ) : (
        <ul className="grid min-w-0 gap-3 min-[901px]:grid-cols-2" aria-label={filter === "owned" ? "Owned titles" : "Locked titles"}>
          {paged.slice.map((t) => {
            const isEquipped = t.title === equipped
            return (
              <li key={t.title} className={cn("flex min-w-0 flex-wrap items-center gap-3 rounded-2xl border bg-card p-4", isEquipped ? "border-teal" : "border-border")}>
                <AppIcon icon={filter === "owned" ? ICON.title : ICON.locked} size="md" tone={isEquipped ? "teal" : "muted"} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="text-base font-extrabold text-foreground [overflow-wrap:anywhere]">{t.title}</p>
                  <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">{isEquipped ? "Equipped" : t.unlockHint}</p>
                </div>
                {filter === "owned" && !isEquipped ? (
                  <button type="button" className={ACC_BTN} disabled={pending} onClick={() => equip(t.title)}>
                    Equip
                  </button>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
      {paged.pageCount > 1 ? <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="Titles" /> : null}
    </div>
  )
}
