"use client"

import { Suspense, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft, ArrowRight } from "lucide-react"
import { StickyPageTabs } from "@/components/app-shell/sticky-page-tabs"
import { useViewParam } from "@/components/account/account-v4"
import { cn } from "@/lib/utils"

/**
 * INT-6: legal pages in the v4 structure (mockups legal.html / privacy.html).
 * A table of contents (side list from 901 px, sticky strip below) switches one section at a time,
 * so the page never becomes a long scroll. `?section=` and `#id` (e.g. /privacy#cookies) open a section.
 */

export type LegalSection = { id: string; title: string; body: ReactNode }

const BTN =
  "inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-base font-bold text-foreground transition-colors hover:bg-muted motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

const subscribeHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb)
  return () => window.removeEventListener("hashchange", cb)
}
const readHash = () => window.location.hash.replace(/^#/, "")
const readServerHash = () => ""

function LegalBody({
  sections,
  view,
  onSelect,
  seeAlso,
}: {
  sections: LegalSection[]
  view: string
  onSelect: (id: string) => void
  seeAlso: { href: string; label: string }
}) {
  const index = Math.max(0, sections.findIndex((s) => s.id === view))
  const current = sections[index]
  const prev = sections[index - 1]
  const next = sections[index + 1]

  function onSideKey(event: KeyboardEvent<HTMLDivElement>) {
    let n: number | null = null
    if (event.key === "ArrowDown") n = (index + 1) % sections.length
    else if (event.key === "ArrowUp") n = (index - 1 + sections.length) % sections.length
    else if (event.key === "Home") n = 0
    else if (event.key === "End") n = sections.length - 1
    if (n === null) return
    event.preventDefault()
    onSelect(sections[n].id)
    document.getElementById(`legal-side-${sections[n].id}`)?.focus({ preventScroll: true })
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6 min-[901px]:grid-cols-[15rem_minmax(0,1fr)] min-[901px]:gap-8">
      <StickyPageTabs
        tabs={sections.map((s) => ({ id: s.id, label: s.title, panelId: "legal-panel" }))}
        value={current.id}
        onChange={onSelect}
        label="Sections"
        idPrefix="legal-strip"
        className="min-w-0 min-[901px]:hidden"
      />
      <div
        role="tablist"
        aria-label="Sections"
        aria-orientation="vertical"
        onKeyDown={onSideKey}
        className="hidden min-w-0 flex-col gap-1 self-start min-[901px]:sticky min-[901px]:top-24 min-[901px]:flex"
      >
        {sections.map((s) => {
          const selected = s.id === current.id
          return (
            <button
              key={s.id}
              id={`legal-side-${s.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="legal-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelect(s.id)}
              className={cn(
                "flex min-h-11 items-center rounded-xl border-l-[3px] px-3 py-2 text-left text-base font-bold transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal",
                selected ? "border-teal bg-muted text-foreground" : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {s.title}
            </button>
          )
        })}
      </div>
      <article
        id="legal-panel"
        role="tabpanel"
        aria-labelledby="legal-section-title"
        className="flex min-w-0 max-w-[72ch] flex-col gap-4 rounded-2xl border border-border bg-card p-4 text-base min-[901px]:p-8 [overflow-wrap:anywhere] [&_p]:leading-relaxed [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2 [&_ul]:pl-6"
      >
        <p className="text-base font-bold text-muted-foreground">
          Section {index + 1} of {sections.length}
        </p>
        <h2 id="legal-section-title" className="-mt-2 text-2xl font-extrabold text-foreground">
          {current.title}
        </h2>
        <div className="flex min-w-0 flex-col gap-4 [&_.mb-4]:mb-0 [&_.mt-4]:mt-0">{current.body}</div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
          {prev ? (
            <button type="button" className={BTN} onClick={() => onSelect(prev.id)}>
              <ArrowLeft className="size-5 shrink-0" aria-hidden />
              <span className="truncate">{prev.title}</span>
            </button>
          ) : (
            <span />
          )}
          {next ? (
            <button type="button" className={BTN} onClick={() => onSelect(next.id)}>
              <span className="truncate">{next.title}</span>
              <ArrowRight className="size-5 shrink-0" aria-hidden />
            </button>
          ) : (
            <Link href={seeAlso.href} className={BTN}>
              See also: {seeAlso.label}
              <ArrowRight className="size-5 shrink-0" aria-hidden />
            </Link>
          )}
        </div>
      </article>
    </div>
  )
}

function LegalTabs({ sections, seeAlso }: { sections: LegalSection[]; seeAlso: { href: string; label: string } }) {
  const ids = sections.map((s) => s.id)
  const [view, setView] = useViewParam(ids, ids[0], "section")
  const hash = useSyncExternalStore(subscribeHash, readHash, readServerHash)
  const [picked, setPicked] = useState(false)
  const fromHash = !picked && ids.includes(hash) ? hash : null
  const select = (id: string) => {
    setPicked(true)
    setView(id)
    if (window.location.hash) {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`)
    }
  }
  return <LegalBody sections={sections} view={fromHash ?? view} onSelect={select} seeAlso={seeAlso} />
}

export function LegalDocV4({
  title,
  sub,
  updated,
  intro,
  sections,
  seeAlso,
}: {
  title: string
  sub?: string
  updated: string
  intro?: ReactNode
  sections: LegalSection[]
  seeAlso: { href: string; label: string }
}) {
  return (
    <main id="main-content" tabIndex={-1} className="flex-1 px-4 pb-16 pt-6 lg:px-6 min-[901px]:pt-10">
      <div className="mx-auto w-full max-w-6xl">
        <Link
          href="/"
          className="mb-2 inline-flex min-h-11 items-center gap-2 text-base font-bold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          <ArrowLeft className="size-5" aria-hidden />
          Back to home
        </Link>
        <div className="mb-6 min-w-0">
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground min-[901px]:text-4xl">{title}</h1>
          <p className="mt-1 text-base text-muted-foreground">
            {sub ? `${sub} · ` : ""}
            {updated}
          </p>
        </div>
        {intro ? <div className="mb-6 max-w-[72ch] rounded-2xl border border-teal/40 bg-card p-4 text-base text-foreground min-[901px]:p-6">{intro}</div> : null}
        <Suspense fallback={<LegalBody sections={sections} view={sections[0].id} onSelect={() => {}} seeAlso={seeAlso} />}>
          <LegalTabs sections={sections} seeAlso={seeAlso} />
        </Suspense>
      </div>
    </main>
  )
}
