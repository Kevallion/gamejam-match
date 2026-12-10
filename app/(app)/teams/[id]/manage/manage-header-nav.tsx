"use client"

import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * Manage page header, same shape as the squad space hero: back links, status, squad name, jam facts.
 * Flat, no card: a rule closes it.
 */
export function ManageHeader({
  teamId,
  name,
  status,
  meta,
}: {
  teamId: string
  name: string
  status?: ReactNode
  meta?: ReactNode
}) {
  return (
    <header className="border-b border-border pb-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <Button
          asChild
          variant="ghost"
          className="-ml-3 min-h-11 gap-2 text-base text-muted-foreground hover:text-foreground"
        >
          <Link prefetch={false} href={`/teams/${teamId}`}>
            <ArrowLeft className="size-4" aria-hidden />
            Back to squad
          </Link>
        </Button>
        <Button
          asChild
          variant="ghost"
          className="min-h-11 gap-2 text-base text-muted-foreground hover:text-foreground"
        >
          <Link href="/dashboard">Back to dashboard</Link>
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        {status}
        <span className="text-base text-muted-foreground">Squad management</span>
      </div>
      <h1 className="mt-2 text-balance break-words text-3xl font-extrabold tracking-tight text-foreground [overflow-wrap:anywhere] max-lg:line-clamp-3 lg:line-clamp-2">
        {name}
      </h1>
      {meta ? <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">{meta}</div> : null}
    </header>
  )
}

export type ManageSection = { id: string; label: string; tone?: "danger" }

/**
 * Section anchors: a vertical list beside the content on lg+ (sticky, no inner scroll), a wrapping
 * row of chips above the content below lg. The section in view is marked with aria-current.
 */
export function ManageSectionNav({ sections }: { sections: readonly ManageSection[] }) {
  const [active, setActive] = useState(sections[0]?.id ?? "")
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return
    const els = sections
      .map((section) => document.getElementById(section.id))
      .filter((el): el is HTMLElement => el !== null)
    if (els.length === 0) return
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]) setActive(visible[0].target.id)
      },
      { rootMargin: "-96px 0px -60% 0px" },
    )
    els.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [sections])

  return (
    <nav aria-label="Manage sections">
      <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
        {sections.map((section) => (
          <li key={section.id} className="max-lg:min-w-0 lg:w-full">
            <a
              href={`#${section.id}`}
              aria-current={active === section.id ? "location" : undefined}
              onClick={() => setActive(section.id)}
              className={cn(
                "inline-flex min-h-11 w-full items-center rounded-full border border-border px-4 text-base font-medium text-muted-foreground transition-colors hover:text-foreground",
                "lg:rounded-xl lg:border-0 lg:px-3",
                "aria-[current=location]:bg-muted aria-[current=location]:text-foreground lg:aria-[current=location]:font-semibold",
                section.tone === "danger" && "text-destructive hover:text-destructive",
              )}
            >
              {section.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
