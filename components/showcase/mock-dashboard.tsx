/* eslint-disable @next/next/no-img-element */
"use client"

import { Bell, Check, Gamepad2, Plus, Search, UsersRound, X } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * HOW-IT-WORKS-VISUALS: Mock 3 mirrors the current v4 dashboard: app top bar with
 * Home / Dashboard / Explore / Squad, greeting header, flat "Needs you" hairline list
 * with an application to accept, and flat "My squads" rows with illustrated tiles.
 */

const NAV = [
  { label: "Home", active: false },
  { label: "Dashboard", active: true },
  { label: "Explore", active: false },
  { label: "Squad", active: false },
]

const SQUADS = [
  { name: "Neon Runners", jam: "GMTK Game Jam 2026", tile: "/art/tile-moss-mirrors.svg", members: 3, seats: 4, captain: true, status: "Recruiting" },
  { name: "Tide Ledger", jam: "Ludum Dare 59", tile: "/art/tile-tide-ledger.svg", members: 4, seats: 4, captain: false, status: "Squad complete" },
]

function MockTopBar() {
  return (
    <div className="border-b border-border/60 bg-card dark:border-white/[0.07]">
      <div className="mx-auto flex min-h-16 w-full items-center gap-3 px-6 py-2">
        <span className="flex min-h-11 shrink-0 items-center gap-2">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-primary text-primary-foreground">
            <Gamepad2 className="size-6" aria-hidden />
          </span>
          <span className="font-display text-lg font-extrabold tracking-tight text-foreground">GameJamCrew</span>
        </span>
        <div className="ml-2 flex items-center gap-2">
          {NAV.map((item) => (
            <span
              key={item.label}
              className={cn(
                "inline-flex min-h-11 items-center rounded-xl border px-3 text-base font-extrabold xl:px-4",
                item.active ? "border-teal/55 bg-teal/15 text-teal" : "border-transparent text-muted-foreground",
              )}
            >
              {item.label}
            </span>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden h-11 w-48 items-center gap-2 rounded-xl border border-border/70 bg-background px-3 text-base text-muted-foreground xl:inline-flex">
            <Search className="size-4" aria-hidden />
            Search
          </span>
          <span className="inline-flex min-h-11 items-center gap-2 rounded-xl border-2 border-[var(--neo-shadow)] bg-pink px-4 text-base font-extrabold text-pink-foreground">
            <Plus className="size-5" aria-hidden />
            Create
          </span>
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-background text-foreground">
            <Bell className="size-5" aria-hidden />
          </span>
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-teal/15 text-base font-extrabold text-foreground">
            PD
          </span>
        </div>
      </div>
    </div>
  )
}

function SectionTitle({ title, meta, action }: { title: string; meta?: string; action?: string }) {
  return (
    <div className="mb-3 flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
      <p className="text-2xl font-extrabold tracking-tight text-foreground">{title}</p>
      {meta ? <span className="text-base font-bold tabular-nums text-muted-foreground">{meta}</span> : null}
      {action ? <span className="ml-auto text-base font-bold text-teal">{action}</span> : null}
    </div>
  )
}

export function MockDashboard() {
  return (
    <div className="min-w-0 bg-background text-foreground">
      <MockTopBar />
      <div className="mx-auto w-full max-w-6xl px-6 pb-8 pt-6">
        <div className="mb-8 flex min-w-0 flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6 dark:border-white/[0.07]">
          <div className="min-w-0">
            <p className="text-base font-bold text-muted-foreground">Wednesday, Dec 23</p>
            <p className="text-3xl font-extrabold tracking-tight text-foreground">Hey PixelDev, ready to jam?</p>
          </div>
          <span className="inline-flex min-h-11 items-center rounded-xl border border-teal bg-teal px-4 text-base font-extrabold text-teal-foreground">
            Post availability
          </span>
        </div>

        <div className="grid min-w-0 gap-10 lg:grid-cols-12 lg:items-start">
          <section className="min-w-0 lg:col-span-7">
            <SectionTitle title="Needs you" meta="1 to answer" action="Open inbox" />
            <p className="mb-1 flex items-center gap-2 text-base font-extrabold text-muted-foreground">
              Applications to review
              <span className="font-bold tabular-nums text-foreground">1</span>
            </p>
            <ul className="flex flex-col divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]">
              <li className="flex min-w-0 flex-col gap-3 py-3.5 xl:flex-row xl:items-center">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-mint/20 text-base font-extrabold text-foreground">
                    SA
                  </span>
                  <div className="min-w-0">
                    <p className="text-base font-extrabold text-foreground [overflow-wrap:anywhere]">
                      SynthWave_Alex applied to Neon Runners
                    </p>
                    <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">
                      Developer <span aria-hidden>·</span> “Happy to help with gameplay and tools in Unity.”
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-teal bg-teal px-4 text-base font-extrabold text-teal-foreground">
                    <Check className="size-4" aria-hidden /> Accept
                  </span>
                  <span className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-background px-4 text-base font-bold text-foreground">
                    <X className="size-4" aria-hidden /> Decline
                  </span>
                </div>
              </li>
              <li className="flex min-w-0 flex-col gap-3 py-3.5 xl:flex-row xl:items-center">
                <div className="min-w-0 flex-1">
                  <p className="text-base font-extrabold text-foreground">You are invited to Lantern Drift</p>
                  <p className="text-base text-muted-foreground">
                    Audio seat <span aria-hidden>·</span> Brackeys Game Jam 2026.2
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-teal bg-teal px-4 text-base font-extrabold text-teal-foreground">
                    <Check className="size-4" aria-hidden /> Accept
                  </span>
                  <span className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-background px-4 text-base font-bold text-foreground">
                    <X className="size-4" aria-hidden /> Decline
                  </span>
                </div>
              </li>
            </ul>
          </section>

          <section className="min-w-0 lg:col-span-5">
            <SectionTitle title="My squads" meta="2" />
            <ul className="flex flex-col divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]">
              {SQUADS.map((squad) => (
                <li key={squad.name} className="flex min-w-0 flex-col gap-3 py-4">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <img src={squad.tile} alt="" aria-hidden="true" className="size-12 shrink-0 rounded-xl object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="text-lg font-extrabold text-foreground [overflow-wrap:anywhere]">{squad.name}</span>
                        <span aria-hidden className="text-muted-foreground">·</span>
                        <span className="text-base font-bold text-muted-foreground">{squad.status}</span>
                        {squad.captain ? (
                          <>
                            <span aria-hidden className="text-muted-foreground">·</span>
                            <span className="text-base font-extrabold text-teal">Captain</span>
                          </>
                        ) : null}
                      </p>
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base text-muted-foreground">
                        <span className="min-w-0 truncate">{squad.jam}</span>
                        <span aria-hidden>·</span>
                        <span className="inline-flex items-center gap-1.5 font-bold tabular-nums text-foreground">
                          <UsersRound className="size-4 text-teal" aria-hidden />
                          {squad.members}/{squad.seats}
                        </span>
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  )
}
