/* eslint-disable @next/next/no-img-element */
"use client"

import { UsersRound } from "lucide-react"
import { TagIconRow, TagMark } from "@/components/tag-icon"
import { cn } from "@/lib/utils"

/**
 * HOW-IT-WORKS-VISUALS: Mock 1 mirrors the current Explore > Squads grid (INT-8 v4 squad card):
 * illustrated SVG cover from public/art, seat count on the cover, jam + engine mark,
 * flat "Needs" role marks, seat gauge and timing with an inline red dot for live jams.
 */

type MockSquad = {
  name: string
  jam: string
  engine: string
  cover: string
  members: number
  seats: number
  needs: string[]
  timing: string
  live: boolean
}

const MOCK_SQUADS: MockSquad[] = [
  {
    name: "Neon Runners",
    jam: "GMTK Game Jam 2026",
    engine: "unity",
    cover: "/art/squad-moss-mirrors.svg",
    members: 3,
    seats: 4,
    needs: ["2d-artist"],
    timing: "Live now",
    live: true,
  },
  {
    name: "The Pixel Knights",
    jam: "Ludum Dare 59",
    engine: "godot",
    cover: "/art/squad-cozy-crabs.svg",
    members: 2,
    seats: 4,
    needs: ["2d-artist", "audio"],
    timing: "Starts Jan 15",
    live: false,
  },
  {
    name: "Chaos Collective",
    jam: "Brackeys Game Jam 2026.2",
    engine: "gamemaker",
    cover: "/art/squad-neon-koi.svg",
    members: 2,
    seats: 5,
    needs: ["developer", "audio"],
    timing: "Starts Jan 22",
    live: false,
  },
]

export function MockExploreTabs({ active }: { active: "squads" | "jammers" }) {
  return (
    <div className="mt-4 flex min-w-0 gap-2 border-b border-border/60 dark:border-white/[0.07]">
      {(["squads", "jammers", "jams"] as const).map((tab) => (
        <span
          key={tab}
          className={cn(
            "-mb-px inline-flex min-h-12 items-center whitespace-nowrap border-b-[3px] px-3 text-base font-extrabold first:pl-0",
            tab === active ? "border-teal text-foreground" : "border-transparent text-muted-foreground",
          )}
        >
          {tab === "squads" ? "Squads" : tab === "jammers" ? "Jammers" : "Jams"}
        </span>
      ))}
    </div>
  )
}

export function MockExploreHeading({ active }: { active: "squads" | "jammers" }) {
  return (
    <div className="px-6 pt-6">
      <p className="text-3xl font-extrabold tracking-tight text-foreground">Explore</p>
      <p className="mt-2 text-base text-muted-foreground">
        Squads with open seats, jammers looking for one, and jams on the calendar.
      </p>
      <MockExploreTabs active={active} />
    </div>
  )
}

function MockSquadCard({ squad }: { squad: MockSquad }) {
  const fillPct = Math.round((squad.members / squad.seats) * 100)
  const spotsLeft = squad.seats - squad.members
  return (
    <article className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border/70 bg-card dark:border-white/[0.08]">
      <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-border/60 bg-muted/30 dark:border-white/[0.07]">
        <img src={squad.cover} alt="" aria-hidden="true" className="size-full object-cover" />
        <span className="pointer-events-none absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-background/85 px-2.5 py-0.5 text-base font-extrabold tabular-nums text-foreground backdrop-blur-[2px]">
          <UsersRound className="size-4 text-teal" aria-hidden />
          {squad.members}/{squad.seats}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-4">
        <div className="min-w-0">
          <p className="min-w-0 text-lg font-extrabold leading-snug text-foreground">
            <span className="line-clamp-2 [overflow-wrap:anywhere]">{squad.name}</span>
          </p>
          <p className="mt-1 flex min-w-0 items-center gap-2 text-base font-semibold text-muted-foreground">
            <TagMark kind="engine" value={squad.engine} size="xs" />
            <span className="min-w-0 truncate">{squad.jam}</span>
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-base text-muted-foreground">
          <span className="font-bold">Needs</span>
          <TagIconRow
            size="compact"
            max={4}
            items={squad.needs.map((role, index) => ({ kind: "role" as const, value: role, key: role + "-" + index }))}
          />
        </div>
        <div className="mt-auto flex flex-col gap-2 pt-2">
          <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn("h-full rounded-full", squad.live ? "bg-pink" : "bg-teal")}
              style={{ width: fillPct + "%" }}
            />
          </div>
          <p
            className={cn(
              "flex min-w-0 items-center gap-2 text-base tabular-nums",
              squad.live ? "font-extrabold text-foreground" : "font-semibold text-muted-foreground",
            )}
          >
            {squad.live ? <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" /> : null}
            <span className="min-w-0 truncate">{squad.timing}</span>
            <span aria-hidden className="text-muted-foreground">·</span>
            <span className="min-w-0 truncate font-semibold text-muted-foreground">
              {spotsLeft === 1 ? "1 spot left" : spotsLeft + " spots left"}
            </span>
          </p>
        </div>
      </div>
    </article>
  )
}

export function MockTeamGrid() {
  return (
    <div className="min-w-0 bg-background pb-8">
      <MockExploreHeading active="squads" />
      <div className="grid min-w-0 grid-cols-3 gap-4 px-6 pt-6">
        {MOCK_SQUADS.map((squad) => (
          <MockSquadCard key={squad.name} squad={squad} />
        ))}
      </div>
    </div>
  )
}
