"use client"

import { useEffect, useState } from "react"
import { Navbar } from "@/components/navbar"
import { JoinTeamModal } from "@/components/join-team-modal"
import { AuthModal } from "@/components/auth-modal"
import type { TeamCardData } from "@/components/team-card"
import { StickyPageTabs, stickyPagePanelId, stickyPageTabId } from "@/components/app-shell/sticky-page-tabs"
import {
  SQUAD_BTN,
  SQUAD_BTN_PRIMARY,
  SimilarSquadsV4,
  SquadMain,
  SquadInfoBoxV4,
  SquadSeatsV4,
  SquadSection,
  SquadTitleV4,
  computeSquadSeats,
  squadSeatsMeta,
  type SquadSeatMember,
} from "@/components/squad/squad-v4"
import { shareLink } from "@/lib/share-link"
import { cn } from "@/lib/utils"
import { CircleCheck, Rocket, Share2 } from "lucide-react"

type RoleOption = { key: string; label: string; color: string; filled?: boolean }

export type PublicRosterMember = {
  userId: string
  username: string
  avatarUrl: string | null
  isCaptain: boolean
}

function computeAvailableRoles(team: TeamCardData): RoleOption[] {
  const filledKeys = team.filledRoleKeys ?? []
  const filledCountByKey: Record<string, number> = {}
  for (const key of filledKeys) {
    filledCountByKey[key] = (filledCountByKey[key] ?? 0) + 1
  }
  const consumedByKey: Record<string, number> = {}
  return team.roles.map((role) => {
    const key = role.key ?? role.label.toLowerCase().replace(/\s+/g, "-")
    const filledForRole = filledCountByKey[key] ?? 0
    const consumed = consumedByKey[key] ?? 0
    const filled = consumed < filledForRole
    consumedByKey[key] = consumed + 1
    return {
      key,
      label: role.label,
      color: role.color,
      filled,
    }
  })
}

interface TeamAnnouncementPublicProps {
  team: TeamCardData
  isLoggedIn: boolean
  roster?: PublicRosterMember[]
  /** Client clock (null before hydration): no status pill until it is read. */
  nowMs?: number | null
}

export function TeamAnnouncementPublic({
  team,
  isLoggedIn,
  roster = [],
  nowMs = null,
}: TeamAnnouncementPublicProps) {
  const [authModalOpen, setAuthModalOpen] = useState(false)
  // INT-4: Overview / Members tabs below 901 px (no chat for visitors).
  const [tab, setTab] = useState<"squad" | "members">("squad")
  // Returning from sign-in with ?apply=1: reopen the application modal, then clean the URL.
  const [applyIntent] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("apply") === "1",
  )
  useEffect(() => {
    if (!applyIntent) return
    const url = new URL(window.location.href)
    url.searchParams.delete("apply")
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`)
  }, [applyIntent])
  const availableRoles = computeAvailableRoles(team)
  const isSquadFull =
    availableRoles.length > 0 && availableRoles.every((role) => role.filled)

  async function handleShare() {
    const openRoleLabels =
      availableRoles.filter((role) => !role.filled).map((role) => role.label).join(", ") || "members"
    const text = `Check out ${team.name} on GameJamCrew! They are looking for: ${openRoleLabels}.`
    const url = `${window.location.origin}/teams/${team.id}`
    await shareLink({ title: team.name, text, url, failureMessage: "Could not share this squad." })
  }

  const seats = computeSquadSeats(team)
  const rosterMembers: SquadSeatMember[] = roster.map((member) => ({
    userId: member.userId,
    username: member.username,
    avatarUrl: member.avatarUrl,
    roleKey: null,
    roleLabel: member.isCaptain ? "Captain" : "Member",
    isLeader: member.isCaptain,
  }))
  const onMobile = (panel: "squad" | "members") => (tab === panel ? undefined : "max-[900px]:hidden")
  const panelAttrs = (panel: "squad" | "members") => ({
    id: stickyPagePanelId("squad", panel),
    role: "tabpanel" as const,
    "aria-labelledby": stickyPageTabId("squad", panel),
  })

  const applyControl = isSquadFull ? (
    <p className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-muted/50 px-4 text-base font-bold text-muted-foreground">
      <CircleCheck className="size-4 text-primary" aria-hidden />
      Squad full
    </p>
  ) : !isLoggedIn ? (
    <button type="button" className={cn(SQUAD_BTN_PRIMARY, "w-full")} onClick={() => setAuthModalOpen(true)}>
      Sign in to apply
    </button>
  ) : (
    <JoinTeamModal
      teamId={team.id}
      teamName={team.name}
      availableRoles={availableRoles}
      ownerUserId={team.user_id}
      autoOpen={applyIntent}
    >
      <button type="button" className={cn(SQUAD_BTN_PRIMARY, "w-full")}>
        <Rocket className="size-4" aria-hidden />
        Request a seat
      </button>
    </JoinTeamModal>
  )

  return (
    <div className="flex min-h-dvh flex-col bg-background min-[901px]:min-h-0">
      <Navbar />
      <SquadMain>
        <section data-squad-public="" className="flex min-w-0 flex-col gap-6 pb-8">
          <SquadTitleV4
            team={team}
            name={team.name}
            engine={team.engine}
            language={team.language}
            jamStartDate={team.jamStartDate ?? null}
            jamEndDate={team.jamEndDate ?? null}
            createdAt={team.createdAt ?? null}
            nowMs={nowMs}
            coverMode={team.cover_mode ?? null}
            gameGenre={team.game_genre ?? null}
            cardStyle={team.card_style ?? null}
            accentColor={team.accent_color ?? null}
            listingTags={team.listing_tags ?? null}
          />

          <StickyPageTabs
            tabs={[
              { id: "squad" as const, label: "Overview" },
              { id: "members" as const, label: "Members" },
            ]}
            value={tab}
            onChange={setTab}
            label="Squad sections"
            idPrefix="squad"
            className="min-[901px]:hidden"
          />

          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8 min-[901px]:grid-cols-[minmax(0,1fr)_20rem] min-[901px]:items-start xl:grid-cols-[minmax(0,1fr)_21rem]">
            <div className="flex min-w-0 flex-col gap-10">
              <SquadSection headingId="squad-about-title" title="About this squad" className={onMobile("squad")} {...panelAttrs("squad")}>
                <p className="max-w-prose whitespace-pre-wrap text-base leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">
                  {team.description || "No description yet."}
                </p>
              </SquadSection>

              <SquadSection
                headingId="squad-seats-title"
                title="Seats"
                meta={squadSeatsMeta(team)}
                className={onMobile("members")}
                {...panelAttrs("members")}
              >
                <SquadSeatsV4
                  members={rosterMembers}
                  seats={seats}
                  emptyMembersNote={
                    rosterMembers.length === 0
                      ? isLoggedIn
                        ? undefined
                        : "Sign in to see who is already in this squad."
                      : undefined
                  }
                />
              </SquadSection>

              <SimilarSquadsV4 team={team} signedIn={isLoggedIn} nowMs={nowMs} className={onMobile("squad")} />
            </div>

            <SquadInfoBoxV4
              team={team}
              members={rosterMembers}
              nowMs={nowMs}
              className={cn("max-[900px]:order-first", onMobile("squad"))}
              primary={applyControl}
            >
              <button type="button" className={cn(SQUAD_BTN, "w-full")} onClick={() => void handleShare()}>
                <Share2 className="size-4" aria-hidden />
                Share
              </button>
            </SquadInfoBoxV4>
          </div>
        </section>
      </SquadMain>
      <AuthModal
        open={authModalOpen}
        onOpenChange={setAuthModalOpen}
        next={`/teams/${team.id}?apply=1`}
      />
    </div>
  )
}
