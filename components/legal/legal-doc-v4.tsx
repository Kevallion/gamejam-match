"use client"

import { Suspense, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft, ArrowRight } from "lucide-react"
import { StickyPageTabs } from "@/components/app-shell/sticky-page-tabs"
import { useViewParam } from "@/components/account/account-v4"
import { cn } from "@/lib/utils"

/**
 * INT-6 / UI-ANTI-AI-P4: legal pages in canvas-first layout.
 * Prose sits directly on bg-background (max-w-3xl, >= 16 px) separated by whisper-thin hairlines,
 * zero bordered card boxes wrapping legal text. `?section=` and `#id` (e.g. /privacy#itch-oauth)
 * keep jumping directly to the matching section.
 */

export type LegalSection = { id: string; title: string; body: ReactNode }

const BTN =
  "inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-xl border border-border/70 bg-background px-4 text-base font-bold text-foreground transition-colors hover:border-teal hover:bg-muted/40 dark:border-white/[0.12] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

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
    <div className="grid min-w-0 grid-cols-1 gap-8 min-[901px]:grid-cols-[15rem_minmax(0,1fr)] min-[901px]:gap-10">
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
        className="hidden min-w-0 flex-col gap-0.5 self-start min-[901px]:sticky min-[901px]:top-24 min-[901px]:flex"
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
                "flex min-h-11 items-center rounded-r-lg border-l-2 px-3 py-2 text-left text-base font-bold transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal",
                selected
                  ? "border-teal bg-muted/40 text-foreground dark:bg-white/[0.04]"
                  : "border-transparent text-muted-foreground hover:bg-muted/30 hover:text-foreground dark:hover:bg-white/[0.02]",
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
        className="flex min-w-0 max-w-3xl flex-col gap-5 text-base min-[901px]:border-l min-[901px]:border-border/60 min-[901px]:pl-10 min-[901px]:dark:border-white/[0.07] [overflow-wrap:anywhere] [&_p]:leading-relaxed [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2 [&_ul]:pl-6"
      >
        <p className="text-base font-bold text-muted-foreground tabular-nums">
          Section {index + 1} of {sections.length}
        </p>
        <h2 id="legal-section-title" className="-mt-2 text-2xl font-extrabold tracking-tight text-foreground">
          {current.title}
        </h2>
        <div className="flex min-w-0 flex-col gap-4 [&_.mb-4]:mb-0 [&_.mt-4]:mt-0">{current.body}</div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-6 dark:border-white/[0.07]">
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
    <main id="main-content" tabIndex={-1} className="flex-1 bg-background px-4 pb-16 pt-6 lg:px-6 min-[901px]:pt-10">
      <div className="mx-auto w-full max-w-6xl">
        <Link
          href="/"
          className="mb-3 inline-flex min-h-11 items-center gap-2 text-base font-bold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          <ArrowLeft className="size-5" aria-hidden />
          Back to home
        </Link>
        <div className="mb-8 min-w-0 border-b border-border/60 pb-6 dark:border-white/[0.07]">
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground min-[901px]:text-4xl">{title}</h1>
          <p className="mt-2 text-base text-muted-foreground">
            {sub ? `${sub} · ` : ""}
            {updated}
          </p>
          {intro ? (
            <div className="mt-5 max-w-3xl rounded-r-xl border-l-2 border-teal bg-muted/35 px-5 py-4 text-base leading-relaxed text-foreground dark:bg-white/[0.03]">
              {intro}
            </div>
          ) : null}
        </div>
        <Suspense fallback={<LegalBody sections={sections} view={sections[0].id} onSelect={() => {}} seeAlso={seeAlso} />}>
          <LegalTabs sections={sections} seeAlso={seeAlso} />
        </Suspense>
      </div>
    </main>
  )
}
