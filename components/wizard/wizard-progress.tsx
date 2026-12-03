import { cn } from "@/lib/utils"

/**
 * Step header shared by the multi-step forms (FORM-1 piste B):
 * step title, "Step n of N" and one segment per step.
 */
export function WizardProgress({
  step,
  total,
  title,
  className,
}: {
  step: number
  total: number
  title: string
  className?: string
}) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="min-w-0 text-xl font-extrabold tracking-tight text-foreground">{title}</h2>
        <span className="shrink-0 text-sm font-semibold text-muted-foreground">
          Step {step} of {total}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Form progress"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={step}
        aria-valuetext={`Step ${step} of ${total}: ${title}`}
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={cn("h-2 rounded-full transition-colors", i < step ? "bg-primary" : "bg-secondary")}
          />
        ))}
      </div>
    </div>
  )
}
