"use client"

import { useCallback, useState, type ReactNode } from "react"
import { useSearchParams } from "next/navigation"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

/**
 * INT-5: shared pieces of the v4 account pages (inbox, my posts, rewards, settings, profiles).
 * Flat cards with thin borders, 16 px text minimum, 44 px targets, 8 px grid.
 */

export const ACC_BTN =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-base font-bold text-foreground transition-[color,background-color,border-color,transform] duration-150 hover:bg-muted active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:cursor-not-allowed disabled:opacity-60"
export const ACC_BTN_PRIMARY =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-teal bg-teal px-4 text-base font-extrabold text-teal-foreground transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:cursor-not-allowed disabled:opacity-60"
export const ACC_BTN_DANGER =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-destructive/60 bg-transparent px-4 text-base font-bold text-destructive transition-[color,background-color,transform] duration-150 hover:bg-destructive/10 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:cursor-not-allowed disabled:opacity-60"
export const ACC_LINK =
  "inline-flex min-h-11 items-center rounded-lg text-base font-bold text-teal underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

/** In-page tabs below the sticky account sub-nav: on mobile they stick under it (4 rem header + 3 rem sub-nav). */
export const ACC_TABS_CLASS = "mb-4 max-[900px]:top-[calc(7rem+env(safe-area-inset-top,0px))] min-[901px]:mb-6"

export function AccountPageHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex min-w-0 flex-wrap items-end justify-between gap-4 min-[901px]:mb-6">
      <div className="min-w-0">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground [overflow-wrap:anywhere] min-[901px]:text-4xl">{title}</h1>
        {sub ? <p className="mt-1 text-base text-muted-foreground">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export function AccountCard({
  title,
  headingId,
  meta,
  action,
  children,
  className,
  as: Tag = "section",
  tone,
}: {
  title?: ReactNode
  headingId?: string
  meta?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
  as?: "section" | "div" | "aside"
  tone?: "danger"
}) {
  return (
    <Tag
      aria-labelledby={title && headingId ? headingId : undefined}
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-2xl border bg-card p-4 min-[901px]:p-6",
        tone === "danger" ? "border-destructive/50" : "border-border",
        className,
      )}
    >
      {title ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h2 id={headingId} className={cn("text-xl font-extrabold text-foreground", tone === "danger" && "text-destructive")}>
            {title}
          </h2>
          {meta ? <span className="text-base font-bold tabular-nums text-muted-foreground">{meta}</span> : null}
          {action ? <div className="ml-auto">{action}</div> : null}
        </div>
      ) : null}
      {children}
    </Tag>
  )
}

/** Empty / error view (role status or alert), the v4 "state-view". */
export function AccountState({
  kind,
  title,
  children,
  actions,
  className,
}: {
  kind: "empty" | "error"
  title: string
  children?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <section
      role={kind === "error" ? "alert" : "status"}
      className={cn(
        "flex min-w-0 flex-col items-start gap-3 rounded-2xl border border-dashed border-border bg-card/60 p-6",
        kind === "error" && "border-solid border-destructive/40",
        className,
      )}
    >
      <h2 className="text-xl font-extrabold text-foreground">{title}</h2>
      {children ? <div className="text-base text-muted-foreground">{children}</div> : null}
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </section>
  )
}

export function AccountSkeleton({ rows = 4, label }: { rows?: number; label: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="flex min-w-0 flex-col gap-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4">
          <Skeleton className="size-11 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-5 w-1/3 rounded" />
            <Skeleton className="h-5 w-2/3 rounded" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** A compact list row (v4 "prow"). */
export function AccountRow({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <li id={id} className={cn("flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border bg-card p-4", className)}>
      {children}
    </li>
  )
}

/**
 * Tab state kept in `?view=` (deep links and reloads land on the same tab) without a navigation:
 * history.replaceState keeps the other params and does not scroll.
 */
export function useViewParam<Id extends string>(ids: readonly Id[], fallback: Id, param = "view") {
  const searchParams = useSearchParams()
  const raw = searchParams.get(param) as Id | null
  const [view, setViewState] = useState<Id>(raw && ids.includes(raw) ? raw : fallback)
  const setView = useCallback(
    (next: Id) => {
      setViewState(next)
      try {
        const url = new URL(window.location.href)
        if (next === fallback) url.searchParams.delete(param)
        else url.searchParams.set(param, next)
        window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`)
      } catch {
        /* ignore */
      }
    },
    [fallback, param],
  )
  return [view, setView, Boolean(raw && ids.includes(raw))] as const
}
