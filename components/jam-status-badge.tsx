import { CalendarDays, Check } from "lucide-react"
import { cn } from "@/lib/utils"
import type { JamListingStatus } from "@/lib/jam-calendar-status"

/** DS-1: jam status is passive metadata — flat inline icon/dot + text, no pill chrome. */
export function JamStatusBadge({
  status,
  className,
  title,
}: {
  status: JamListingStatus
  className?: string
  title?: string
}) {
  const live = status.phase === "live"
  return (
    <span
      title={title}
      className={cn(
        "inline-flex w-fit items-center gap-1.5 text-base font-semibold",
        live ? "font-extrabold text-foreground" : "text-muted-foreground",
        className,
      )}
    >
      {live ? (
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
      ) : status.phase === "upcoming" ? (
        <CalendarDays className="size-4 shrink-0" aria-hidden />
      ) : status.phase === "ended" ? (
        <Check className="size-4 shrink-0" aria-hidden />
      ) : null}
      {status.label}
    </span>
  )
}
