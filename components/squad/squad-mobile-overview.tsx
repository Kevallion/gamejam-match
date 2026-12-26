"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { SquadMobileAccordion, SquadMobileTabSummary } from "@/components/squad/squad-mobile-accordion"
import { cn } from "@/lib/utils"

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

type OverviewSection = "about" | "seats" | "jam" | "similar"

const DEFAULT_OPEN: Record<OverviewSection, boolean> = {
  about: true,
  seats: true,
  jam: false,
  similar: false,
}

export function SquadMobileOverview({
  description,
  aboutExtra,
  seats,
  seatsMeta,
  jam,
  similar,
  showSetupLink,
  teamId,
}: {
  description: string
  aboutExtra?: ReactNode
  seats: ReactNode
  seatsMeta: string
  jam: ReactNode
  similar: ReactNode
  showSetupLink: boolean
  teamId: string
}) {
  const [open, setOpen] = useState(DEFAULT_OPEN)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [aboutClamped, setAboutClamped] = useState(false)
  const aboutRef = useRef<HTMLParagraphElement | null>(null)
  const allOpen = open.about && open.seats && open.jam && open.similar

  useEffect(() => {
    const el = aboutRef.current
    if (!el || aboutOpen || !open.about) return
    setAboutClamped(el.scrollHeight > el.clientHeight + 1)
  }, [description, aboutOpen, open.about])

  const toggle = (section: OverviewSection) => {
    setOpen((prev) => ({ ...prev, [section]: !prev[section] }))
  }

  return (
    <div className="flex min-w-0 flex-col">
      <SquadMobileTabSummary
        summary="Squad overview"
        extra={
          showSetupLink ? (
            <Link
              prefetch={false}
              href={`/teams/${teamId}/manage?section=settings`}
              className={cn("inline-flex min-h-11 items-center text-base font-bold text-teal underline-offset-4 hover:underline", FOCUS)}
            >
              Set up squad
            </Link>
          ) : null
        }
        allOpen={allOpen}
        onToggleAll={() =>
          setOpen(
            allOpen
              ? { about: false, seats: false, jam: false, similar: false }
              : { about: true, seats: true, jam: true, similar: true },
          )
        }
      />
      <SquadMobileAccordion id="mobile-about" title="About this squad" open={open.about} onToggle={() => toggle("about")}>
        {description ? (
          <div className="flex min-w-0 flex-col items-start gap-2">
            <p
              ref={aboutRef}
              className={cn(
                "max-w-prose whitespace-pre-wrap text-base leading-relaxed text-foreground/90 [overflow-wrap:anywhere]",
                !aboutOpen && "line-clamp-6",
              )}
            >
              {description}
            </p>
            {aboutClamped || aboutOpen ? (
              <button
                type="button"
                className={cn(
                  "inline-flex min-h-11 items-center rounded text-base font-bold text-teal underline-offset-4 hover:underline",
                  FOCUS,
                )}
                aria-expanded={aboutOpen}
                onClick={() => setAboutOpen((value) => !value)}
              >
                {aboutOpen ? "Show less" : "Show more"}
              </button>
            ) : null}
          </div>
        ) : (
          <p className="text-base text-muted-foreground">No description yet.</p>
        )}
        {aboutExtra}
      </SquadMobileAccordion>
      <SquadMobileAccordion
        id="mobile-seats"
        title="Seats"
        meta={seatsMeta}
        open={open.seats}
        onToggle={() => toggle("seats")}
      >
        {seats}
      </SquadMobileAccordion>
      <SquadMobileAccordion id="mobile-jam" title="Jam" open={open.jam} onToggle={() => toggle("jam")}>
        {jam}
      </SquadMobileAccordion>
      <SquadMobileAccordion
        id="mobile-similar"
        title="More squads like this"
        open={open.similar}
        onToggle={() => toggle("similar")}
      >
        {similar}
      </SquadMobileAccordion>
    </div>
  )
}
