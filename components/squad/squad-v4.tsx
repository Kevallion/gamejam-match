"use client"

/* eslint-disable @next/next/no-img-element */

import { useEffect, useState, type HTMLAttributes, type ReactNode } from "react"
import Link from "next/link"
import { CalendarDays, Clock, Crown, Heart, UsersRound } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"
import { MainRegion } from "@/components/main-region"
import { useIsInAppShell } from "@/components/app-shell/app-shell-context"
import { UserAvatar } from "@/components/user-avatar"
import { TagLabel, TagMark } from "@/components/tag-icon"
import { EXPERIENCE_RANK, EXPERIENCE_STYLES } from "@/lib/constants"
import { DiscordIcon } from "@/components/brand-icons"
import { JamStatusBadge } from "@/components/jam-status-badge"
import { JamTitleBlock, TeamCard, type TeamCardData } from "@/components/team-card"
import { squadCoverSrc, squadTileSrc } from "@/lib/v4-art"
import type { AccentColor, CardStyle } from "@/lib/team-style-schema"
import { formatListingTagsText, normalizeAccentColor, normalizeCardStyle, normalizeListingTags } from "@/lib/team-style-ui"
import { PagerA } from "@/components/ui/pager-a"
import { usePaged } from "@/components/explore/use-paged"
import { SquadInfoBar } from "@/components/squad/squad-info-bar"
import { computeJamProgress, squadStatus } from "@/components/squad/squad-header"
import { getJamListingStatus } from "@/lib/jam-calendar-status"
import { FLEXIBLE_DATES_LABEL, formatListingDatesLabel, listingHasRealJamDates } from "@/lib/listing-dates"
import { TEAMS_READABLE_COLUMNS } from "@/lib/team-discord"
import { fetchTeamMemberCounts } from "@/lib/team-member-counts"
import { formatTeamToCardData, type TeamRowDb } from "@/lib/team-utils"

/*
 * INT-4: squad page v4 (notes/itch-mockup/v4/squad.html).
 * Shared by the squad space (members) and the public squad page (visitors), so both read the same way:
 * breadcrumb, title block, Overview / Members / Chat tabs on mobile, a main column and an info box.
 */

export const SQUAD_BTN =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-base font-bold text-foreground transition-[color,background-color,border-color,transform] duration-150 hover:border-teal active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
export const SQUAD_BTN_PRIMARY =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-base font-extrabold text-primary-foreground transition-[color,background-color,transform] duration-150 hover:bg-primary/85 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
const LINK_MORE =
  "inline-flex min-h-11 items-center text-base font-bold text-teal underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal rounded"

type PanelAttrs = Pick<HTMLAttributes<HTMLElement>, "id" | "role" | "aria-labelledby" | "aria-busy">

/** "x of y filled": a squad can hold more members than roles it listed, so y is never below x. */
export function squadSeatsMeta(team: TeamCardData) {
  return `${team.members} of ${Math.max(team.maxMembers, team.members)} filled`
}

export type SquadOpenSeat = { key: string; label: string; filled: boolean }

/** Roles sought, each marked filled when an accepted member holds it (same rule as the public page). */
export function computeSquadSeats(team: TeamCardData): SquadOpenSeat[] {
  const filledCount: Record<string, number> = {}
  for (const key of team.filledRoleKeys ?? []) filledCount[key] = (filledCount[key] ?? 0) + 1
  const used: Record<string, number> = {}
  return team.roles.map((role) => {
    const key = role.key ?? role.label.toLowerCase().replace(/\s+/g, "-")
    const consumed = used[key] ?? 0
    used[key] = consumed + 1
    return { key, label: role.label, filled: consumed < (filledCount[key] ?? 0) }
  })
}

/* ——— Page frame ——— */

/**
 * Main landmark for the squad views. Inside the signed-in shell the shell pads the page; signed-out
 * visitors get the standalone frame (no shell), so the gutters and width cap are added here.
 */
export function SquadMain({ children }: { children: ReactNode }) {
  const inAppShell = useIsInAppShell()
  return (
    <MainRegion className={cn("flex-1", !inAppShell && "mx-auto w-full max-w-[1200px] px-4 pb-12 pt-6 sm:px-6 min-[901px]:pt-8")}>
      {children}
    </MainRegion>
  )
}

/* ——— Title block ——— */

export function SquadTitleV4({
  team,
  name,
  engine,
  language,
  jamStartDate,
  jamEndDate,
  createdAt,
  nowMs,
  end,
  coverMode,
  gameGenre,
  cardStyle,
  accentColor,
  listingTags,
}: {
  team: TeamCardData | null
  name: string
  engine: string
  language: string
  jamStartDate: string | null
  jamEndDate: string | null
  createdAt: string | null
  nowMs: number | null
  /** Optional control at the end of the status row (owner's jam XP claim). */
  end?: ReactNode
  /** Cover choice; falls back to the team's own fields, then to engine art. */
  coverMode?: "engine" | "genre" | null
  gameGenre?: string | null
  cardStyle?: CardStyle | null
  accentColor?: AccentColor | null
  listingTags?: string[] | null
}) {
  const status =
    nowMs !== null ? getJamListingStatus(jamStartDate, jamEndDate, { createdAtIso: createdAt, nowMs }) : null
  const artKey = team?.id || name
  const artMode = coverMode ?? team?.cover_mode ?? null
  const artGenre = gameGenre ?? team?.game_genre ?? null
  const coverSrc = squadCoverSrc(artKey, engine, artMode, artGenre)
  const tileSrc = squadTileSrc(artKey, engine, artMode, artGenre)
  const resolvedStyle = normalizeCardStyle(cardStyle ?? team?.card_style)
  const resolvedAccent = normalizeAccentColor(accentColor ?? team?.accent_color)
  const resolvedTagsText = formatListingTagsText(normalizeListingTags(listingTags ?? team?.listing_tags))
  const totalSeats = team ? Math.max(team.maxMembers, team.members, 1) : null
  return (
    <div data-squad-accent={resolvedAccent} className="flex min-w-0 flex-col gap-4">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-base font-bold text-muted-foreground">
        <Link href="/teams" className="inline-flex min-h-11 items-center rounded text-teal underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-teal">
          Explore
        </Link>
        <span aria-hidden>/</span>
        <Link href="/teams" className="inline-flex min-h-11 items-center rounded underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-teal">
          Squads
        </Link>
      </nav>

      {/* INT-8 / S8: v4 illustrated squad banner or minimal 4 px accent bar */}
      <div className="flex min-w-0 flex-col">
        {resolvedStyle === "minimal" ? (
          <>
            <div className="h-1 w-full rounded-full bg-[var(--squad-accent)]" aria-hidden="true" />
            <div className="flex min-w-0 flex-wrap items-center gap-2 pt-3">
              {status && status.phase !== "dates_pending" ? <JamStatusBadge status={squadStatus(status)} /> : null}
              {team && totalSeats !== null ? (
                <span className="inline-flex items-center gap-1.5 text-base font-extrabold tabular-nums text-foreground">
                  <UsersRound className="size-4 text-[var(--squad-accent)]" aria-hidden />
                  {team.members}/{totalSeats}
                  <span className="sr-only"> seats filled</span>
                </span>
              ) : null}
              {end}
            </div>
          </>
        ) : (
          <>
            <div className="relative h-32 w-full overflow-hidden rounded-2xl border border-border/60 border-b-2 border-b-[var(--squad-accent)] bg-muted/30 dark:border-white/[0.07] dark:border-b-[var(--squad-accent)] min-[901px]:h-44">
              <img src={coverSrc} alt="" aria-hidden="true" className="size-full object-cover" />
            </div>
            <div className="flex min-w-0 items-end gap-4 px-3 min-[901px]:px-5">
              <div className="relative z-10 -mt-8 size-16 shrink-0 overflow-hidden rounded-2xl border-2 border-background bg-card min-[901px]:-mt-10 min-[901px]:size-20">
                <img src={tileSrc} alt="" aria-hidden="true" className="size-full object-cover" />
              </div>
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 pt-2">
                {status && status.phase !== "dates_pending" ? <JamStatusBadge status={squadStatus(status)} /> : null}
                {team && totalSeats !== null ? (
                  <span className="inline-flex items-center gap-1.5 text-base font-extrabold tabular-nums text-foreground">
                    <UsersRound className="size-4 text-[var(--squad-accent)]" aria-hidden />
                    {team.members}/{totalSeats}
                    <span className="sr-only"> seats filled</span>
                  </span>
                ) : null}
                {end}
              </div>
            </div>
          </>
        )}
        <h1 className="mt-3 text-balance text-2xl font-extrabold tracking-tight text-foreground [overflow-wrap:anywhere] min-[901px]:text-4xl">
          {name}
        </h1>
        {resolvedTagsText ? (
          <p className="mt-1.5 text-base text-muted-foreground [overflow-wrap:anywhere]">
            {resolvedTagsText}
          </p>
        ) : null}
      </div>

      <SquadInfoBar
        team={team}
        engine={engine}
        language={language}
        jamStartDate={jamStartDate}
        jamEndDate={jamEndDate}
        createdAt={createdAt}
      />
    </div>
  )
}

/* ——— Sections ——— */

export function SquadSection({
  headingId,
  title,
  meta,
  action,
  className,
  children,
  ...rest
}: {
  headingId: string
  title: string
  meta?: ReactNode
  action?: ReactNode
  className?: string
  children: ReactNode
} & PanelAttrs) {
  return (
    <section aria-labelledby={headingId} className={cn("flex min-w-0 flex-col gap-4", className)} {...rest}>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id={headingId} className="text-2xl font-extrabold tracking-tight text-foreground">
          {title}
        </h2>
        {meta ? <span className="text-base font-bold text-muted-foreground">{meta}</span> : null}
        {action ? <span className="ml-auto">{action}</span> : null}
      </div>
      {children}
    </section>
  )
}

/* ——— Seats ——— */

export type SquadSeatMember = {
  userId: string
  username: string
  avatarUrl: string | null
  roleKey: string | null
  roleLabel: string
  isLeader: boolean
  discordUsername?: string | null
}

type SeatRow = { kind: "member"; member: SquadSeatMember } | { kind: "open"; seat: SquadOpenSeat; index: number }

const ROW = "grid min-h-18 min-w-0 grid-cols-[3rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2 px-2 py-4 min-[561px]:grid-cols-[3.5rem_minmax(0,1fr)_auto]"

/**
 * v4 "Seats": members first, then the open seats (dashed). Pager A: 6 rows per page on desktop, 4 on mobile.
 */
export function SquadSeatsV4({
  members,
  seats,
  currentUserId,
  showKudos = false,
  openSeatAction,
  emptyMembersNote,
}: {
  members: SquadSeatMember[]
  seats: SquadOpenSeat[]
  currentUserId?: string | null
  showKudos?: boolean
  openSeatAction?: ReactNode
  emptyMembersNote?: ReactNode
}) {
  const open = seats.filter((s) => !s.filled)
  const rows: SeatRow[] = [
    ...members.map((member) => ({ kind: "member" as const, member })),
    ...open.map((seat, index) => ({ kind: "open" as const, seat, index })),
  ]
  const paged = usePaged(rows, 6, 4)
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {emptyMembersNote ? <p className="text-base text-muted-foreground">{emptyMembersNote}</p> : null}
      <ul className="flex min-w-0 flex-col divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]" aria-label="Seats">
        {paged.slice.map((row) =>
          row.kind === "member" ? (
            <MemberRow
              key={`m-${row.member.userId}`}
              member={row.member}
              isYou={row.member.userId === currentUserId}
              showKudos={showKudos}
            />
          ) : (
            <li key={`o-${row.seat.key}-${row.index}`} className={cn(ROW, "bg-transparent")}>
              <span className="grid size-12 place-items-center rounded-full border-2 border-dashed border-control-border min-[561px]:size-14">
                <TagMark kind="role" value={row.seat.key} size="sm" />
              </span>
              <div className="min-w-0">
                <p className="text-lg font-extrabold text-foreground [overflow-wrap:anywhere]">{row.seat.label} wanted</p>
                <p className="text-base font-bold text-muted-foreground">Open seat</p>
              </div>
              {openSeatAction ? <div className="col-span-2 min-[561px]:col-span-1">{openSeatAction}</div> : null}
            </li>
          ),
        )}
      </ul>
      {rows.length > 0 && open.length === 0 ? (
        <p className="text-base text-muted-foreground">Every seat is filled.</p>
      ) : null}
      {paged.pageCount > 1 ? (
        <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="Seats" />
      ) : null}
    </div>
  )
}

function MemberRow({ member, isYou, showKudos }: { member: SquadSeatMember; isYou: boolean; showKudos: boolean }) {
  return (
    <li className={cn(ROW, "transition-colors hover:bg-muted/40 motion-reduce:transition-none", showKudos && !isYou && "grid-cols-[3rem_minmax(0,1fr)_auto]")}>
      <UserAvatar src={member.avatarUrl} fallbackName={member.username} size="lg" decorative className="max-[560px]:size-12" />
      <div className="min-w-0">
        <p className="text-lg font-extrabold text-foreground">
          <Link
            prefetch={false}
            href={`/jammer/${member.userId}`}
            className="inline-flex min-h-11 items-center rounded [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-teal"
          >
            {member.username}
          </Link>
          {isYou ? <span className="text-base font-bold text-muted-foreground">{" \u00b7 You"}</span> : null}
        </p>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-base font-bold text-muted-foreground">
          {member.isLeader ? (
            <span className="inline-flex items-center gap-1.5 font-extrabold text-amber-ink">
              <Crown className="size-4" aria-hidden />
              Captain
            </span>
          ) : member.roleKey ? (
            <TagLabel kind="role" value={member.roleKey} size="sm" wrap />
          ) : (
            <span>{member.roleLabel}</span>
          )}
          {member.discordUsername ? (
            <span className="inline-flex min-w-0 max-w-full items-center gap-1">
              <DiscordIcon className="size-4 shrink-0" aria-hidden />
              <span className="sr-only">Discord: </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{member.discordUsername}</span>
            </span>
          ) : null}
        </div>
      </div>
      {showKudos && !isYou ? (
        <Link
          prefetch={false}
          href={`/jammer/${member.userId}`}
          aria-label={`Give kudos to ${member.username}`}
          className="inline-flex size-11 items-center justify-center rounded-xl border border-control-border bg-lavender/10 text-lavender-text hover:bg-lavender/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          <Heart className="size-4" aria-hidden />
        </Link>
      ) : null}
    </li>
  )
}

/* ——— Info box ——— */

export function SquadInfoBoxV4({
  team,
  members,
  nowMs,
  primary,
  children,
  className,
  ...rest
}: {
  team: TeamCardData | null
  members: { userId: string; username: string; avatarUrl: string | null }[]
  nowMs: number | null
  primary?: ReactNode
  children?: ReactNode
  className?: string
} & PanelAttrs) {
  const seats = team ? computeSquadSeats(team) : []
  const open = seats.filter((s) => !s.filled)
  const start = team?.jamStartDate ?? null
  const end = team?.jamEndDate ?? null
  const created = team?.createdAt ?? null
  const datesLabel = listingHasRealJamDates(start, end, created) ? formatListingDatesLabel(start, end, created) : FLEXIBLE_DATES_LABEL
  const status = nowMs !== null ? getJamListingStatus(start, end, { createdAtIso: created, nowMs }) : null
  const progress = nowMs !== null && status?.phase === "live" ? computeJamProgress(start, end, nowMs) : null
  const percent = progress ? Math.round((progress.day / progress.totalDays) * 100) : status?.phase === "ended" ? 100 : 0
  const timeLabel = progress
    ? progress.daysLeft <= 0
      ? "Last day"
      : `${progress.daysLeft} day${progress.daysLeft === 1 ? "" : "s"} left`
    : status && status.phase !== "dates_pending"
      ? squadStatus(status).label
      : null
  const rawLevel = team?.level.key?.trim().toLowerCase() ?? ""
  // Only levels the tag set knows (or "all"); anything else is left out rather than shown blank.
  const levelKey = rawLevel === "all" || EXPERIENCE_STYLES[rawLevel] || EXPERIENCE_RANK[rawLevel] ? rawLevel : ""
  const seatTotal = Math.max(team?.maxMembers ?? 0, team?.members ?? 0, members.length)
  const shownAvatars = members.slice(0, 6)
  const shownOpen = open.slice(0, Math.max(0, 8 - shownAvatars.length))

  return (
    <aside
      aria-label="Squad info"
      className={cn(
        "flex min-w-0 flex-col gap-5 border-t border-border/60 pt-6 dark:border-white/[0.07] min-[901px]:border-l min-[901px]:border-t-0 min-[901px]:pl-8 min-[901px]:pt-0",
        className,
      )}
      {...rest}
    >
      {primary ? <div className="flex min-w-0 flex-col gap-2">{primary}</div> : null}
      {shownAvatars.length + shownOpen.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2" aria-label={`${team?.members ?? members.length} of ${seatTotal} seats filled`} role="img">
          {shownAvatars.map((m) => (
            <UserAvatar key={m.userId} src={m.avatarUrl} fallbackName={m.username} size="xs" decorative className="size-11 border-2 border-background" />
          ))}
          {shownOpen.map((s, i) => (
            <span key={`${s.key}-${i}`} className="grid size-11 place-items-center rounded-full border-2 border-dashed border-control-border">
              <TagMark kind="role" value={s.key} size="xs" />
            </span>
          ))}
        </div>
      ) : null}
      <h2 className="text-xl font-extrabold text-foreground">Jam</h2>
      <dl className="flex min-w-0 flex-col gap-3 text-base">
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <dt className="font-bold text-muted-foreground">Event</dt>
          <dd className="min-w-0 text-right font-extrabold text-foreground [overflow-wrap:anywhere]">
            {team ? <JamTitleBlock team={team} className="inline-flex min-h-11 items-center" /> : null}
            {!team?.jam && !team?.itchJam?.title ? "Open project" : null}
          </dd>
        </div>
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <dt className="font-bold text-muted-foreground">Dates</dt>
          <dd className="inline-flex min-w-0 items-center gap-2 font-extrabold tabular-nums text-foreground">
            <CalendarDays className="size-4 shrink-0 text-teal" aria-hidden />
            <span className="[overflow-wrap:anywhere]">{datesLabel}</span>
          </dd>
        </div>
        {timeLabel ? (
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <dt className="font-bold text-muted-foreground">Time left</dt>
              <dd className="inline-flex items-center gap-2 font-extrabold tabular-nums text-foreground">
                <Clock className="size-4 shrink-0 text-teal" aria-hidden />
                {timeLabel}
              </dd>
            </div>
            <div
              role="img"
              aria-label={progress ? `Jam progress, day ${progress.day} of ${progress.totalDays}` : timeLabel}
              className="h-2 overflow-hidden rounded-full border border-border bg-muted"
            >
              <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
            </div>
          </div>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <dt className="font-bold text-muted-foreground">Open roles</dt>
          <dd className="flex min-w-0 flex-wrap justify-end gap-2 font-bold text-foreground">
            {open.length === 0 ? (
              <span className="text-muted-foreground">Squad complete</span>
            ) : (
              open.map((s, i) => <TagLabel key={`${s.key}-${i}`} kind="role" value={s.key} size="sm" wrap />)
            )}
          </dd>
        </div>
        {team?.teamVibe?.key ? (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <dt className="font-bold text-muted-foreground">Style</dt>
            <dd className="min-w-0 font-bold text-foreground">
              <TagLabel kind="style" value={team.teamVibe.key} size="sm" wrap />
            </dd>
          </div>
        ) : null}
        {levelKey ? (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <dt className="font-bold text-muted-foreground">Level</dt>
            <dd className="min-w-0 font-bold text-foreground">
              {levelKey === "all" ? "Any level" : <TagLabel kind="level" value={levelKey} size="sm" wrap />}
            </dd>
          </div>
        ) : null}
      </dl>
      {children ? <div className="flex min-w-0 flex-col gap-2 border-t border-border pt-4">{children}</div> : null}
    </aside>
  )
}

/* ——— More squads like this ——— */

type SimilarState = "loading" | "ready" | "error"

function useSimilarSquads(team: TeamCardData | null, signedIn: boolean) {
  const [state, setState] = useState<SimilarState>("loading")
  const [items, setItems] = useState<TeamCardData[]>([])
  const [attempt, setAttempt] = useState(0)
  const teamId = team?.id ?? null
  const jam = (team?.itchJam?.title || team?.jam || "").trim().toLowerCase()
  const engine = (team?.engine || "").trim().toLowerCase()
  useEffect(() => {
    if (!teamId) return
    let cancelled = false
    const run = async () => {
      setState("loading")
      const select = signedIn ? `${TEAMS_READABLE_COLUMNS}, team_members(id, role, user_id)` : TEAMS_READABLE_COLUMNS
      // One read of the newest open listings; the ranking (same jam, then same engine) is done here.
      const { data, error } = await supabase
        .from("teams")
        .select(select)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(36)
      if (cancelled) return
      if (error || !Array.isArray(data)) {
        setState("error")
        return
      }
      let rows = (data as unknown as TeamRowDb[]).filter((row) => row.id !== teamId)
      if (!signedIn) {
        const counts = await fetchTeamMemberCounts(supabase, rows.map((row) => row.id))
        if (cancelled) return
        rows = rows.map((row) => ({
          ...row,
          team_members: Array.from({ length: counts[row.id] ?? 0 }, (_, i) => ({ id: `${row.id}:${i}`, role: null, user_id: null })),
        })) as TeamRowDb[]
      }
      const score = (row: TeamRowDb) =>
        (jam && (row.game_name ?? "").trim().toLowerCase() === jam ? 2 : 0) +
        (engine && (row.engine ?? "").trim().toLowerCase() === engine ? 1 : 0)
      const ranked = rows
        .map((row, index) => ({ row, index, s: score(row) }))
        .sort((a, b) => b.s - a.s || a.index - b.index)
        .slice(0, 12)
        .map(({ row }) => formatTeamToCardData(row))
      setItems(ranked)
      setState("ready")
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [teamId, jam, engine, signedIn, attempt])
  return { state, items, retry: () => setAttempt((n) => n + 1) }
}

export function SimilarSquadsV4({
  team,
  signedIn,
  className,
  hideHeading = false,
  ...rest
}: {
  team: TeamCardData | null
  signedIn: boolean
  nowMs: number | null
  className?: string
  hideHeading?: boolean
} & PanelAttrs) {
  const { state, items, retry } = useSimilarSquads(team, signedIn)
  // One row of 3 cards on desktop, 4 compact rows on mobile.
  const paged = usePaged(items, 3, 4)
  const body = (
    <>
      {state === "loading" ? (
        <div className="grid gap-3 min-[901px]:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className={cn("h-36 animate-pulse rounded-2xl border border-border bg-muted/40 motion-reduce:animate-none", i > 0 && "hidden min-[901px]:block")} />
          ))}
        </div>
      ) : state === "error" ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-4">
          <p className="text-base text-muted-foreground">We couldn&apos;t load similar squads right now.</p>
          <button type="button" onClick={retry} className={SQUAD_BTN}>
            Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-4">
          <p className="text-base text-muted-foreground">No similar squads right now.</p>
          <Link href="/teams" className={SQUAD_BTN}>
            Browse squads
          </Link>
        </div>
      ) : (
        <>
          <ul className="grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {paged.slice.map((item) => (
              <li key={item.id} className="min-h-0 h-full min-w-0">
                <TeamCard team={item} />
              </li>
            ))}
          </ul>
          {paged.pageCount > 1 ? (
            <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="More squads like this" />
          ) : null}
        </>
      )}
    </>
  )

  if (hideHeading) {
    return (
      <div className={cn("flex min-w-0 flex-col gap-4", className)} aria-busy={state === "loading" || undefined} {...rest}>
        <Link href="/teams" className={LINK_MORE}>
          Browse all
        </Link>
        {body}
      </div>
    )
  }

  return (
    <SquadSection
      headingId="squad-similar-title"
      title="More squads like this"
      action={
        <Link href="/teams" className={LINK_MORE}>
          Browse all
        </Link>
      }
      className={className}
      aria-busy={state === "loading" || undefined}
      {...rest}
    >
      {body}
    </SquadSection>
  )
}

/** Mobile tab ids keep the existing ?tab= values (dashboard and manage link to ?tab=chat). */
export const SQUAD_V4_TABS = ["squad", "members", "chat"] as const
export type SquadV4Tab = (typeof SQUAD_V4_TABS)[number]
