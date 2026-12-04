"use client"

import { useRef, type ReactNode } from "react"
import type { DateRange, Matcher } from "react-day-picker"
import { formatDateSafe } from "@/lib/safe-date-format"
import { selectDateRangeDay } from "@/lib/date-range-selection"
import { CalendarDays } from "lucide-react"
import { useIsMobile } from "@/hooks/use-mobile"
import { Button } from "@/components/ui/button"
import { useIdleLoad } from "@/hooks/use-idle-component"
import { Label } from "@/components/ui/label"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer"
import { cn } from "@/lib/utils"

// DS-28: react-day-picker only renders inside the popover / drawer, so it is fetched on idle.
type CalendarComponent = typeof import("@/components/ui/calendar").Calendar
let LoadedCalendar: CalendarComponent | null = null
const loadCalendar = () =>
  import("@/components/ui/calendar").then((m) => {
    LoadedCalendar = m.Calendar
  })
const isCalendarLoaded = () => LoadedCalendar !== null

/** Shared chrome for all range date pickers (create team, availability, manage). */
export const DATE_RANGE_POPOVER_CONTENT_CLASS =
  "w-auto rounded-2xl border-border/60 p-0 shadow-[3px_3px_0_0_var(--neo-shadow)]"

const TRIGGER_CLASS =
  "h-12 w-full justify-start gap-3 rounded-xl border-border/60 bg-secondary/50"

const DRAWER_CONTENT_CLASS = "rounded-t-3xl border-border/60 bg-card"

export type DateRangeFieldProps = {
  label: string
  value: DateRange | undefined
  onChange: (next: DateRange | undefined) => void
  placeholder: string
  drawerTitle: string
  /** `short`: "MMM d" (availability); `long`: "MMM d, yyyy" (jam listings). */
  dateFormat?: "short" | "long"
  /** Separator between start and end in the trigger label. */
  rangeSeparator?: string
  disabled?: Matcher
  /** Desktop only; mobile always uses 1 month. */
  numberOfMonthsDesktop?: 1 | 2
  helperText?: ReactNode
  /** Optional id for the visible label */
  labelId?: string
}

function formatRangeLabel(
  range: DateRange | undefined,
  dateFormat: "short" | "long",
  separator: string,
  placeholder: string,
): string {
  if (!range?.from) return placeholder
  const pattern = dateFormat === "short" ? "MMM d" : "MMM d, yyyy"
  const fromLabel = formatDateSafe(range.from, pattern)
  if (!fromLabel) return placeholder
  if (range.to) {
    const toLabel = formatDateSafe(range.to, pattern)
    return toLabel ? `${fromLabel}${separator}${toLabel}` : fromLabel
  }
  return fromLabel
}

/**
 * Calendrier plage unique pour toute l’app : mêmes classes trigger, popover, drawer et Calendar.
 */
export function DateRangeField({
  label,
  value,
  onChange,
  placeholder,
  drawerTitle,
  dateFormat = "long",
  rangeSeparator,
  disabled,
  numberOfMonthsDesktop = 2,
  helperText,
  labelId,
}: DateRangeFieldProps) {
  const isMobile = useIsMobile()
  const calendarReady = useIdleLoad(loadCalendar, isCalendarLoaded)
  const sep =
    rangeSeparator ?? (dateFormat === "short" ? " - " : " → ")
  const display = formatRangeLabel(value, dateFormat, sep, placeholder)
  const lastSelectAt = useRef(0)
  const lastDayKey = useRef<number | null>(null)

  function handleDayClick(day: Date) {
    const dayKey = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
    const now = Date.now()
    if (lastDayKey.current === dayKey && now - lastSelectAt.current < 250) return
    lastSelectAt.current = now
    lastDayKey.current = dayKey
    onChange(selectDateRangeDay(value, day))
  }

  const calendar = calendarReady && LoadedCalendar ? (
    <LoadedCalendar
      mode="range"
      min={1}
      selected={value}
      // Controlled range: DayPicker would otherwise set from and to to the same day,
      // then a second event on the end date collapses the start.
      onSelect={() => {}}
      onDayClick={handleDayClick}
      disabled={disabled}
      numberOfMonths={isMobile ? 1 : numberOfMonthsDesktop}
      showOutsideDays={false}
      className="max-[359px]:p-0"
    />
  ) : (
    <p className="p-4 text-base text-muted-foreground" role="status">
      Loading calendar…
    </p>
  )

  return (
    <div className="flex flex-col gap-3">
      <Label
        id={labelId}
        className="text-sm font-bold text-foreground"
      >
        {label}
      </Label>
      {isMobile ? (
        <Drawer>
          <DrawerTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className={cn(
                TRIGGER_CLASS,
                !value?.from && "text-muted-foreground",
              )}
            >
              <CalendarDays className="size-4 shrink-0 text-primary" />
              <span className="min-w-0 truncate">{display}</span>
            </Button>
          </DrawerTrigger>
          <DrawerContent className={DRAWER_CONTENT_CLASS}>
            <DrawerHeader className="text-left">
              <DrawerTitle className="text-base font-semibold text-foreground">
                {drawerTitle}
              </DrawerTitle>
            </DrawerHeader>
            <div className="flex justify-center px-1 pb-4 min-[360px]:px-4">{calendar}</div>
            <DrawerFooter className="flex flex-row gap-3 px-4 pb-6 pt-0">
              <DrawerClose asChild>
                <Button type="button" className="flex-1 rounded-xl">
                  Done
                </Button>
              </DrawerClose>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
      ) : (
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className={cn(
                TRIGGER_CLASS,
                !value?.from && "text-muted-foreground",
              )}
            >
              <CalendarDays className="size-4 shrink-0 text-primary" />
              <span className="min-w-0 truncate">{display}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent
            className={DATE_RANGE_POPOVER_CONTENT_CLASS}
            align="start"
          >
            {calendar}
          </PopoverContent>
        </Popover>
      )}
      {helperText ? (
        <p className="text-xs text-muted-foreground">{helperText}</p>
      ) : null}
    </div>
  )
}
