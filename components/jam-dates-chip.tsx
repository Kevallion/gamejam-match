import { AppIcon } from "@/components/ui/app-icon"
import { ICON } from "@/lib/icons"
import { formatJamCalendarDate } from "@/lib/jam-date-utc"
import {
  FLEXIBLE_DATES_LABEL,
  formatListingDatesLabel,
  listingHasRealJamDates,
} from "@/lib/listing-dates"
import { cn } from "@/lib/utils"

type JamDatesChipProps = {
  jamStartDate?: string | null
  jamEndDate?: string | null
  createdAt?: string | null
  /** `flexible` (default): no real range shows « Dates flexibles ». `end`: still show a lone end date. */
  empty?: "flexible" | "end"
  /** Plain inline text (no border or neo stamp) where the neo chip does not fit next to the status pill (squad card at 390px). */
  compact?: boolean
  className?: string
}

/** Neo date chip: UTC calendar days via formatJamCalendarDate, or « Dates flexibles ». */
export function JamDatesChip({
  jamStartDate,
  jamEndDate,
  createdAt,
  empty = "flexible",
  compact = false,
  className,
}: JamDatesChipProps) {
  const label = listingHasRealJamDates(jamStartDate, jamEndDate, createdAt)
    ? formatListingDatesLabel(jamStartDate, jamEndDate, createdAt)
    : empty === "end"
      ? (formatJamCalendarDate(jamEndDate) ??
        formatJamCalendarDate(jamStartDate) ??
        FLEXIBLE_DATES_LABEL)
      : FLEXIBLE_DATES_LABEL

  if (compact) {
    return (
      <span
        className={cn(
          "inline-flex min-w-0 max-w-full items-center gap-2 text-xs font-semibold text-muted-foreground",
          className,
        )}
      >
        <AppIcon icon={ICON.dates} size="md" tone="teal" />
        <span className="min-w-0 truncate">{label}</span>
      </span>
    )
  }

  return (
    <span
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-2 rounded-xl border border-border bg-card px-3 py-1 text-base font-semibold text-foreground shadow-[3px_3px_0_0_var(--neo-shadow)]",
        className,
      )}
    >
      <AppIcon icon={ICON.dates} size="md" tone="teal" />
      <span className="min-w-0 truncate">{label}</span>
    </span>
  )
}
