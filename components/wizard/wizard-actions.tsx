"use client"

import { useRef, type ReactNode } from "react"
import { useKeyboardInset } from "@/hooks/use-keyboard-inset"
import { cn } from "@/lib/utils"

/**
 * Bottom action bar shared by the announcement wizards (FORM-1).
 * Mobile: fixed to the bottom, above the safe area and the on-screen keyboard.
 * Desktop: back in the flow under the form.
 */
export function WizardActions({
  hint,
  children,
  className,
}: {
  hint?: ReactNode
  children: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  useKeyboardInset(ref)
  return (
    <div
      ref={ref}
      className={cn(
        "app-wizard-actions fixed inset-x-0 z-40 border-t border-border/60 bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] md:static md:mt-4 md:border-none md:bg-transparent md:p-0",
        className,
      )}
    >
      <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3">
        {hint ? <div className="hidden min-w-0 text-xs text-muted-foreground md:block">{hint}</div> : null}
        <div className="flex flex-1 items-center justify-between gap-3 md:shrink-0 md:flex-none">{children}</div>
      </div>
    </div>
  )
}
