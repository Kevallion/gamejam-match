import { Check } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * INT-6: v4 step indicator (mockup `.steps`): one numbered item per step on a thin bottom rule,
 * the current one in teal. Below 640 px only the current step keeps its label, the others show
 * their number, so four steps fit at 320 px without scrolling.
 */
export function StepsV4({
  labels,
  current,
  label = "Steps",
  className,
}: {
  labels: readonly string[]
  /** 1-based current step. */
  current: number
  label?: string
  className?: string
}) {
  return (
    <ol aria-label={label} className={cn("flex min-w-0 gap-2", className)}>
      {labels.map((text, i) => {
        const n = i + 1
        const state = n === current ? "current" : n < current ? "done" : "todo"
        return (
          <li
            key={text}
            aria-current={state === "current" ? "step" : undefined}
            className={cn(
              "flex min-h-12 min-w-0 items-center gap-2 border-b-[3px] px-1 py-2 text-base font-extrabold sm:flex-1 sm:px-2",
              state === "current" ? "flex-1 border-teal text-foreground" : "border-border text-muted-foreground",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-full border text-base tabular-nums",
                state === "current" && "border-teal bg-teal text-teal-foreground",
                state === "done" && "border-teal text-teal",
                state === "todo" && "border-control-border",
              )}
            >
              {state === "done" ? <Check className="size-4" /> : n}
            </span>
            <span className={cn("min-w-0 truncate", state !== "current" && "max-sm:sr-only")}>
              {text}
              {state === "done" ? <span className="sr-only"> (done)</span> : null}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
