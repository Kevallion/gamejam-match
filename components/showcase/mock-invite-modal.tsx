"use client"

import { Mail, MessageSquareText, Send, Target, UserRoundPlus } from "lucide-react"
import { TagMark } from "@/components/tag-icon"
import { MockExploreHeading } from "@/components/showcase/mock-team-grid"
import { cn } from "@/lib/utils"

/**
 * HOW-IT-WORKS-VISUALS: Mock 2 mirrors Explore > Jammers (flat v4 jammer cards: tonal strip,
 * overlapping avatar, username, role / engine / language marks, flat experience dots,
 * no RPG level or title) with the restrained "Invite Jammer" dialog and its teal Send invite button.
 */

type MockJammer = {
  name: string
  initials: string
  tone: string
  role: string
  engine: string
  lang: string
  level: string
  rank: number
}

const MOCK_JAMMERS: MockJammer[] = [
  { name: "BeatMaker99", initials: "BM", tone: "bg-lavender/15", role: "audio", engine: "unity", lang: "EN", level: "Regular", rank: 3 },
  { name: "PixelWitch", initials: "PW", tone: "bg-teal/15", role: "2d-artist", engine: "godot", lang: "FR", level: "Junior", rank: 2 },
  { name: "SynthWave_Alex", initials: "SA", tone: "bg-peach/15", role: "developer", engine: "unity", lang: "EN", level: "Regular", rank: 3 },
  { name: "MossyMoth", initials: "MM", tone: "bg-mint/15", role: "game-design", engine: "godot", lang: "EN", level: "Beginner", rank: 1 },
]

function MockJammerCard({ jammer, highlight = false }: { jammer: MockJammer; highlight?: boolean }) {
  return (
    <article
      className={cn(
        "flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border bg-card",
        highlight ? "border-teal" : "border-border/70 dark:border-white/[0.08]",
      )}
    >
      <div aria-hidden="true" className={cn("h-14 w-full", jammer.tone)} />
      <div className="flex flex-1 flex-col gap-3 px-4 pb-4">
        <div className="-mt-7 flex items-end justify-between gap-2">
          <span className="grid size-14 place-items-center rounded-full border-2 border-card bg-muted text-base font-extrabold text-foreground">
            {jammer.initials}
          </span>
          <span className="grid size-11 shrink-0 place-items-center rounded-xl text-muted-foreground">
            <Mail className="size-4" aria-hidden />
          </span>
        </div>
        <p className="min-w-0 truncate text-lg font-extrabold leading-snug text-foreground">{jammer.name}</p>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <TagMark kind="role" value={jammer.role} size="compact" />
          <TagMark kind="engine" value={jammer.engine} size="compact" />
          <span className="inline-flex min-h-6 items-center rounded-md bg-muted/70 px-1.5 text-base font-extrabold leading-none text-foreground">
            {jammer.lang}
          </span>
        </div>
        <div className="mt-auto flex items-center gap-2 pt-1 text-base font-semibold text-muted-foreground">
          <span className="inline-flex items-center gap-1" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((dot) => (
              <span key={dot} className={cn("size-2 rounded-full", dot <= jammer.rank ? "bg-teal" : "bg-muted-foreground/30")} />
            ))}
          </span>
          <span className="truncate">{jammer.level}</span>
        </div>
      </div>
    </article>
  )
}

function MockInviteDialog() {
  return (
    <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xl dark:border-white/[0.1]">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-lavender" />
      <div className="px-6 pb-4 pt-6">
        <div className="flex items-center gap-2">
          <span className="flex size-9 items-center justify-center rounded-xl bg-lavender/15">
            <Mail className="size-4 text-lavender" aria-hidden />
          </span>
          <p className="text-lg font-extrabold tracking-tight text-foreground">Invite Jammer</p>
        </div>
        <p className="mt-3 flex flex-wrap items-center gap-x-1.5 text-base text-muted-foreground">
          <span>Inviting</span>
          <span className="font-extrabold text-foreground">BeatMaker99</span>
          <span>to</span>
          <span className="font-extrabold text-foreground">Neon Runners</span>
          <span aria-hidden>·</span>
          <span>GMTK Game Jam 2026</span>
        </p>
        <p className="mt-2 text-base leading-relaxed text-muted-foreground">
          Specify the role you need and write a message to convince this jammer.
        </p>
      </div>

      <div className="flex flex-col gap-4 px-6 pb-2">
        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-2 text-base font-bold text-foreground">
            <Target className="size-4 text-primary" aria-hidden />
            Role offered
          </p>
          <div className="flex flex-wrap gap-2">
            {[
              { key: "audio", selected: true },
              { key: "2d-artist", selected: false },
            ].map((role) => (
              <span
                key={role.key}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-full px-3 py-2 text-base font-semibold",
                  role.selected
                    ? "bg-teal/15 text-foreground ring-2 ring-primary ring-offset-2 ring-offset-card"
                    : "border border-border/70 bg-secondary/40 text-foreground",
                )}
              >
                <TagMark kind="role" value={role.key} size="compact" />
                {role.key === "audio" ? "Audio" : "2D Artist"}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-2 text-base font-bold text-foreground">
            <MessageSquareText className="size-4 text-lavender" aria-hidden />
            Your message
          </p>
          <div className="relative min-h-[104px] rounded-xl border border-border/60 bg-secondary/50 p-3 pb-8 dark:border-white/[0.08]">
            <p className="text-base leading-relaxed text-foreground">
              {"Hey! We're building a cyberpunk runner for GMTK and your sound design is exactly what we need."}
            </p>
            <span className="absolute bottom-3 right-3 text-base tabular-nums text-muted-foreground/70">104/500</span>
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-2 px-6 pb-6 pt-2">
        <span className="inline-flex min-h-11 items-center rounded-xl px-4 text-base font-bold text-muted-foreground">Cancel</span>
        <span className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-base font-bold text-primary-foreground">
          <Send className="size-4" aria-hidden />
          Send invite
        </span>
      </div>
    </div>
  )
}

export function MockInviteModal() {
  return (
    <div className="relative min-h-[640px] min-w-0 bg-background pb-8">
      <MockExploreHeading active="jammers" />
      <div className="px-6 pt-6">
        <p className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
          <UserRoundPlus className="size-5 text-teal" aria-hidden />
          Jammers looking for a squad
        </p>
        <div className="mt-4 grid min-w-0 grid-cols-4 gap-4">
          {MOCK_JAMMERS.map((jammer, i) => (
            <MockJammerCard key={jammer.name} jammer={jammer} highlight={i === 0} />
          ))}
        </div>
      </div>
      <div className="absolute inset-0 flex items-center justify-center bg-background/70 px-6 pb-6 pt-10 backdrop-blur-[1px]">
        <MockInviteDialog />
      </div>
    </div>
  )
}
