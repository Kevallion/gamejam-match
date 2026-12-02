"use client"

import { Badge } from "@/components/ui/badge"
import { useInView } from "@/hooks/use-in-view"
import { cn } from "@/lib/utils"
import type { JamListingStatus } from "@/lib/jam-calendar-status"

export function JamStatusBadge({
  status,
  className,
  title,
}: {
  status: JamListingStatus
  className?: string
  title?: string
}) {
  // Pause the looping Live ping while the badge is off-screen (colour and token unchanged).
  const [pingRef, pingInView] = useInView<HTMLSpanElement>()
  return (
    <Badge
      variant="outline"
      title={title}
      className={cn(
        "w-fit gap-2 rounded-full px-3 py-0.5 text-xs font-semibold",
        status.badgeClassName,
        className,
      )}
    >
      {status.phase === "live" ? (
        <span ref={pingRef} className="relative inline-flex size-2 shrink-0" aria-hidden>
          <span
            className="absolute inline-flex size-full animate-ping rounded-full bg-destructive opacity-60 motion-reduce:hidden"
            style={pingInView ? undefined : { animationPlayState: "paused" }}
          />
          <span className="relative inline-flex size-2 rounded-full bg-destructive" />
        </span>
      ) : null}
      {status.label}
    </Badge>
  )
}
