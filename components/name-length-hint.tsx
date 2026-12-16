"use client"

import { checkNameLength, countNameCharacters, type NameLimit } from "@/lib/name-limits"
import { cn } from "@/lib/utils"

/**
 * INT-4 (NOM-1 front end): visible "n/max" counter under a name field, plus the error from
 * lib/name-limits. Counts trimmed code points, like the server. Too long shows at once; too short
 * shows once `showShort` is set (after a submit attempt), so an empty field is not red on load.
 */
export function nameLengthError(value: string, limit: NameLimit, showShort: boolean): string | null {
  const check = checkNameLength(value, limit)
  if (check.ok) return null
  if (check.length > limit.max || showShort) return check.error
  return null
}

export function NameLengthHint({
  id,
  value,
  limit,
  error,
}: {
  /** Input id; the hint ids are `${id}-count` and `${id}-error` (use them in aria-describedby). */
  id: string
  value: string
  limit: NameLimit
  error: string | null
}) {
  const count = countNameCharacters(value.trim())
  const over = count > limit.max
  return (
    <div className="flex min-w-0 items-start justify-between gap-4 text-base">
      <p id={`${id}-error`} role={error ? "alert" : undefined} className="min-w-0 font-bold text-destructive">
        {error}
      </p>
      <p id={`${id}-count`} className={cn("shrink-0 tabular-nums", over ? "font-bold text-destructive" : "text-muted-foreground")}>
        <span aria-hidden>
          {count}/{limit.max}
        </span>
        <span className="sr-only">{`${count} of ${limit.max} characters, minimum ${limit.min}`}</span>
      </p>
    </div>
  )
}

export function nameDescribedBy(id: string) {
  return `${id}-count ${id}-error`
}
