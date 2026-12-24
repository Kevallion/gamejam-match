"use client"

import { ViewTransition, type ComponentProps, type ReactNode } from "react"
import Link from "next/link"
import { Cpu, ExternalLink, Eye, Pencil, Share2 } from "lucide-react"
import { toast } from "sonner"
import { toSafeExternalUrl } from "@/lib/safe-url"
import type { ProfileCard } from "@/components/profile-card"
import { UserAvatar } from "@/components/user-avatar"
import { TagMark } from "@/components/tag-icon"
import { shortLanguageCode } from "@/components/team-card"
import {
  ENGINE_OPTIONS_WITH_ANY,
  engineOptionKey,
  JAM_STYLE_OPTIONS,
  LANGUAGE_OPTIONS,
  ROLE_OPTIONS,
} from "@/lib/constants"
import { StickyPageTabs, stickyPagePanelId, stickyPageTabId } from "@/components/app-shell/sticky-page-tabs"
import { PagerA } from "@/components/ui/pager-a"
import { usePaged } from "@/components/explore/use-paged"
import { ProfileItchGamesSection } from "@/components/profile/profile-itch-games-section"
import { ProfileBanner } from "@/components/profile/profile-banner"
import {
  profileAccentStyle,
  resolveBannerPreset,
  resolveProfileAccent,
  resolveProfileSectionOrder,
  type ProfileSection,
} from "@/lib/profile-style-ui"
import type { ProfileItchGame } from "@/lib/itch-games-schema"
import {
  ACC_BTN,
  ACC_BTN_PRIMARY,
  ACC_LINK,
  useViewParam,
} from "@/components/account/account-v4"

/**
 * Pass 2 Anti-AI UI (UI-ANTI-AI-P2): canvas-first jammer profile (own and others').
 * Open canvas header, whisper-thin hairline dividers, flat passive metadata,
 * flat hairline lists for squads/history, earned clickable cards only for shipped games.
 */

const VIEWS = ["about", "squads", "history"] as const
const PREFIX = "jammer"

export type JammerProfileV4Props = {
  isOwn: boolean
  displayName: string
  card: Omit<ComponentProps<typeof ProfileCard>, "size" | "className">
  bio: string
  portfolioUrl: string | null
  level: number
  currentTitle: string
  completedJamsCount: number
  kudosTotal?: number
  discordHandle?: string | null
  currentRows: ReactNode[]
  historyRows: ReactNode[]
  badges: ReactNode
  kudosControl?: ReactNode
  inviteControl?: ReactNode
  /** Shipped itch.io games shown on the profile. */
  shippedGames?: ProfileItchGame[]
  /** True when the own profile has nothing filled in yet (no bio, roles, engine or squads). */
  emptyOwn?: boolean
  /** S7 visual profile customization (optional; falls back to defaults). */
  bannerPreset?: string | null
  profileAccent?: string | null
  profileSectionOrder?: readonly string[] | null
}

function labelOf(options: readonly { value: string; label: string }[], raw: string | null | undefined): string | null {
  const v = raw?.trim()
  if (!v) return null
  const k = v.toLowerCase()
  if (k === "any") return null
  return options.find((o) => o.value === k)?.label ?? v
}

function PagedRows({ rows, label, desktop, mobile }: { rows: ReactNode[]; label: string; desktop: number; mobile: number }) {
  const paged = usePaged(rows, desktop, mobile)
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ul
        className="divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]"
        aria-label={label}
      >
        {paged.slice.map((row, i) => (
          <li key={(paged.page - 1) * paged.size + i} className="min-w-0">
            {row}
          </li>
        ))}
      </ul>
      {paged.pageCount > 1 ? <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label={label} /> : null}
    </div>
  )
}

function InlineEmptyState({
  title,
  body,
  action,
}: {
  title: string
  body: string
  action?: ReactNode
}) {
  return (
    <div
      role="status"
      className="flex min-w-0 flex-col items-start gap-3 border-t border-border/60 py-6 dark:border-white/[0.07]"
    >
      <div className="min-w-0 space-y-1">
        <p className="text-lg font-extrabold text-foreground">{title}</p>
        <p className="text-base text-muted-foreground">{body}</p>
      </div>
      {action ? <div className="flex flex-wrap gap-2">{action}</div> : null}
    </div>
  )
}

export function JammerProfileV4({
  isOwn,
  displayName,
  card,
  bio,
  portfolioUrl,
  level,
  currentTitle,
  completedJamsCount,
  kudosTotal = 0,
  discordHandle,
  currentRows,
  historyRows,
  badges,
  kudosControl,
  inviteControl,
  shippedGames = [],
  emptyOwn,
  bannerPreset,
  profileAccent,
  profileSectionOrder,
}: JammerProfileV4Props) {
  const resolvedBanner = resolveBannerPreset(bannerPreset)
  const resolvedAccent = resolveProfileAccent(profileAccent)
  const resolvedSectionOrder = resolveProfileSectionOrder(profileSectionOrder)
  const [view, setView] = useViewParam(VIEWS, "about")
  const tabs = [
    { id: "about" as const, label: "About" },
    { id: "squads" as const, label: "Squads", count: currentRows.length },
    { id: "history" as const, label: "Jam history", count: historyRows.length },
  ]
  const panel = (t: (typeof VIEWS)[number]) => ({
    role: "tabpanel" as const,
    id: stickyPagePanelId(PREFIX, t),
    "aria-labelledby": stickyPageTabId(PREFIX, t),
    hidden: view !== t,
  })

  // Collect role badges (from roleSlots or defaultRole/secondaryRole)
  const roleKeys: string[] =
    card.roleSlots && card.roleSlots.length > 0
      ? card.roleSlots.map((r) => r.role)
      : [card.defaultRole, card.secondaryRole].filter((r): r is string => Boolean(r && r.trim()))

  const engineLabel = labelOf(ENGINE_OPTIONS_WITH_ANY, card.defaultEngine)
  const languageLabel = labelOf(LANGUAGE_OPTIONS, card.defaultLanguage)
  const languageCode = card.defaultLanguage ? shortLanguageCode(card.defaultLanguage) : ""
  const jamStyleLabel = labelOf(JAM_STYLE_OPTIONS, card.jamStyle)

  const derivedHandle = displayName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "")
    .slice(0, 28)
  const handleClean = discordHandle?.trim().replace(/^@/, "") || derivedHandle || "jammer"
  const subtitleParts = [
    `@${handleClean}`,
    currentTitle,
    `Level ${level}`,
  ].filter(Boolean)

  const engineKey = engineOptionKey(card.defaultEngine)
  const hasEngineIcon = ["godot", "unity", "unreal", "gamemaker", "construct", "defold", "gdevelop"].includes(engineKey)

  const handleShare = async () => {
    if (typeof window === "undefined") return
    const url = window.location.href
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: `${displayName} — GameJamCrew`, url })
        return
      }
      await navigator.clipboard.writeText(url)
      toast.success("Profile link copied")
    } catch {
      // Clipboard unavailable or user cancelled share
    }
  }

  const avatarEl = (
    <UserAvatar
      src={card.avatarUrl}
      fallbackName={card.fallbackName || displayName}
      size="lg"
      className="size-20 ring-1 ring-border/70 dark:ring-white/[0.1] min-[901px]:size-24"
    />
  )

  const stats = [
    { value: completedJamsCount, label: "Jams" },
    { value: kudosTotal, label: "Kudos" },
    { value: currentRows.length, label: "Squads" },
  ]

  const renderProfileSection = (section: ProfileSection) => {
    if (section === "about") {
      return (
        <section key="about" data-profile-section="about" aria-labelledby="jammer-about-heading" className="min-w-0 space-y-3">
          <h2 id="jammer-about-heading" className="text-xl font-extrabold text-foreground">
            About
          </h2>
          {bio ? (
            <p className="whitespace-pre-line text-base leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">
              {bio}
            </p>
          ) : isOwn ? (
            <p className="text-base text-muted-foreground">
              No bio yet.{" "}
              <Link href="/dashboard?tab=settings" className={ACC_LINK}>
                Add one in Settings
              </Link>
            </p>
          ) : (
            <p className="text-base text-muted-foreground">{displayName} has not written a bio yet.</p>
          )}
        </section>
      )
    }

    if (section === "games") {
      return (
        <div key="games" data-profile-section="games" className="min-w-0">
          <ProfileItchGamesSection isOwn={isOwn} displayName={displayName} initialGames={shippedGames} />
        </div>
      )
    }

    if (section === "squads") {
      return (
        <section key="squads" data-profile-section="squads" aria-labelledby="jammer-squads-inline-heading" className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 id="jammer-squads-inline-heading" className="text-xl font-extrabold text-foreground">
              Squads
            </h2>
            <span className="text-base font-bold tabular-nums text-muted-foreground">
              {currentRows.length}
            </span>
          </div>
          {currentRows.length === 0 ? (
            <p className="text-base text-muted-foreground">
              {isOwn ? "You are not in a squad yet." : `${displayName} is not in a squad right now.`}
            </p>
          ) : (
            <PagedRows rows={currentRows} label="Current squads" desktop={4} mobile={3} />
          )}
        </section>
      )
    }

    return (
      <section key="badges" data-profile-section="badges" aria-labelledby="jammer-badges" className="min-w-0 space-y-3">
        <h2 id="jammer-badges" className="text-xl font-extrabold text-foreground">
          Badges
        </h2>
        <div className="empty:hidden">{badges}</div>
        <p className="hidden text-base text-muted-foreground [div:empty+&]:block">No badges earned yet.</p>
      </section>
    )
  }

  return (
    <div
      style={profileAccentStyle(resolvedAccent)}
      data-profile-accent={resolvedAccent}
      className="profile-accent-scope mx-auto w-full min-w-0 max-w-6xl"
    >
      {!isOwn ? (
        <nav aria-label="Breadcrumb" className="mb-4">
          <ol className="flex min-w-0 flex-wrap items-center gap-x-2 text-base text-muted-foreground">
            <li>
              <Link href="/teams" className={ACC_LINK}>
                Explore
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li>
              <Link href="/teams?tab=jammers" className={ACC_LINK}>
                Jammers
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="min-w-0 font-bold text-foreground [overflow-wrap:anywhere]">
              {displayName}
            </li>
          </ol>
        </nav>
      ) : null}

      {resolvedBanner !== "none" ? (
        <ProfileBanner preset={resolvedBanner} className="mb-5" />
      ) : null}

      {/* Canvas-first profile header with DS-1 accent line */}
      <section
        aria-label={`${displayName}'s profile`}
        className="mb-6 flex min-w-0 flex-col gap-5 border-b border-border/60 pb-6 dark:border-white/[0.07] min-[901px]:mb-8 min-[901px]:flex-row min-[901px]:items-center min-[901px]:justify-between"
      >
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
          <div className="shrink-0">
            {card.avatarTransitionName ? (
              <ViewTransition name={card.avatarTransitionName} share="vt-morph" default="none">
                {avatarEl}
              </ViewTransition>
            ) : (
              avatarEl
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="min-w-0">
              {isOwn ? (
                <p className="text-base font-bold text-muted-foreground">My profile</p>
              ) : null}
              <h1 className="text-3xl font-extrabold tracking-tight text-foreground [overflow-wrap:anywhere] min-[901px]:text-4xl">
                {displayName}
              </h1>
              <p
                className="mt-1 text-base font-bold tabular-nums [overflow-wrap:anywhere]"
                style={{ color: "var(--profile-accent)" }}
              >
                {subtitleParts.join(" · ")}
              </p>
            </div>

            {/* Role, engine, language & jam-style metadata (flat inline, zero pills) */}
            {roleKeys.length > 0 || engineLabel || languageLabel || jamStyleLabel || card.badges ? (
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-base font-bold text-foreground">
                {roleKeys.map((roleKey, idx) => (
                  <span key={`${roleKey}-${idx}`} className="inline-flex items-center gap-1.5">
                    <TagMark kind="role" value={roleKey} size="xs" />
                    <span>{labelOf(ROLE_OPTIONS, roleKey) ?? roleKey}</span>
                  </span>
                ))}
                {engineLabel && card.defaultEngine ? (
                  <span className="inline-flex max-w-full items-center gap-1.5">
                    {hasEngineIcon ? (
                      <TagMark kind="engine" value={card.defaultEngine} size="xs" />
                    ) : (
                      <Cpu className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    )}
                    <span className="truncate">{engineLabel}</span>
                  </span>
                ) : null}
                {languageLabel ? (
                  <span className="inline-flex items-center gap-1.5">
                    {languageCode ? <span className="font-extrabold text-teal">{languageCode}</span> : null}
                    <span>{languageLabel}</span>
                  </span>
                ) : null}
                {jamStyleLabel ? (
                  <span className="text-muted-foreground">{jamStyleLabel}</span>
                ) : null}
                {card.badges}
              </div>
            ) : null}
          </div>
        </div>

        {/* Actions (only controls backed by existing routes/actions) */}
        <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2">
          {isOwn ? (
            <>
              <Link href="/dashboard?tab=settings" className={ACC_BTN_PRIMARY}>
                <Pencil className="size-4" aria-hidden />
                Edit profile
              </Link>
              <Link href="/dashboard?tab=settings#settings-public" className={ACC_BTN}>
                <Eye className="size-4" aria-hidden />
                Directory visibility
              </Link>
              <button type="button" onClick={() => void handleShare()} className={ACC_BTN}>
                <Share2 className="size-4" aria-hidden />
                Share
              </button>
            </>
          ) : (
            <>
              {inviteControl ? <div className="w-full sm:w-auto">{inviteControl}</div> : null}
              {kudosControl ? <div className="w-full sm:w-auto">{kudosControl}</div> : null}
              <button type="button" onClick={() => void handleShare()} className={ACC_BTN}>
                <Share2 className="size-4" aria-hidden />
                Share
              </button>
            </>
          )}
          {toSafeExternalUrl(portfolioUrl) ? (
            <a href={toSafeExternalUrl(portfolioUrl) ?? undefined} target="_blank" rel="noopener noreferrer" className={ACC_BTN}>
              Portfolio
              <ExternalLink className="size-4" aria-hidden />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null}
        </div>
      </section>

      {isOwn && emptyOwn ? (
        <div
          role="status"
          className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-muted/40 px-4 py-4 min-[901px]:mb-8"
        >
          <p className="min-w-0 flex-1 basis-56 text-base text-muted-foreground">
            <span className="font-extrabold text-foreground">Your profile is empty.</span>{" "}
            Add your roles, engine and a short bio so captains know what you bring.
          </p>
          <Link href="/dashboard?tab=settings" className={ACC_BTN_PRIMARY}>
            Complete profile
          </Link>
        </div>
      ) : null}

      <StickyPageTabs tabs={tabs} value={view} onChange={setView} label="Profile sections" idPrefix={PREFIX} className="mb-6 min-[901px]:mb-8" />

      <div {...panel("about")}>
        <div className="grid min-w-0 gap-10 min-[901px]:grid-cols-12 min-[901px]:items-start">
          <div className="flex min-w-0 flex-col divide-y divide-border/60 dark:divide-white/[0.07] min-[901px]:col-span-8 [&>*:not(:first-child)]:pt-8 [&>*:not(:last-child)]:pb-8">
            {resolvedSectionOrder.length > 0 ? (
              resolvedSectionOrder.map((sec) => renderProfileSection(sec))
            ) : (
              <p className="text-base text-muted-foreground">
                {isOwn
                  ? "All profile sections are currently hidden. Update your section order in Settings."
                  : `${displayName} has hidden their profile sections.`}
              </p>
            )}
          </div>

          <aside
            aria-label="Profile summary"
            className="flex min-w-0 flex-col gap-8 border-t border-border/60 pt-8 dark:border-white/[0.07] min-[901px]:col-span-4 min-[901px]:border-l min-[901px]:border-t-0 min-[901px]:pl-8 min-[901px]:pt-0"
          >
            <section aria-labelledby="jammer-stats" className="min-w-0 space-y-4">
              <h2 id="jammer-stats" className="text-xl font-extrabold text-foreground">
                At a glance
              </h2>
              <dl className="grid grid-cols-3 gap-4 border-y border-border/60 py-4 dark:border-white/[0.07]">
                {stats.map((stat) => (
                  <div key={stat.label} className="min-w-0">
                    <dd
                      className="text-3xl font-extrabold tabular-nums leading-none"
                      style={{ color: "var(--profile-accent)" }}
                    >
                      {stat.value}
                    </dd>
                    <dt className="mt-1.5 text-base font-bold text-muted-foreground">{stat.label}</dt>
                  </div>
                ))}
              </dl>
            </section>
          </aside>
        </div>
      </div>

      <div {...panel("squads")}>
        {currentRows.length === 0 ? (
          <InlineEmptyState
            title={isOwn ? "You are not in a squad yet" : `${displayName} is not in a squad right now`}
            body={
              isOwn
                ? "Join an open squad or form one for the next jam."
                : "Invite them from their profile when you form a squad."
            }
            action={
              isOwn ? (
                <Link href="/teams" className={ACC_BTN_PRIMARY}>
                  Browse squads
                </Link>
              ) : undefined
            }
          />
        ) : (
          <PagedRows rows={currentRows} label="Current squads" desktop={6} mobile={4} />
        )}
      </div>

      <div {...panel("history")}>
        {historyRows.length === 0 ? (
          <InlineEmptyState
            title="No completed jams yet"
            body={
              isOwn
                ? "Finish a jam with a squad to add it to your history."
                : `${displayName} has no completed jams listed yet.`
            }
          />
        ) : (
          <PagedRows rows={historyRows} label="Jam history" desktop={6} mobile={4} />
        )}
      </div>
    </div>
  )
}
