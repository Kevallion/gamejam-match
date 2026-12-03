"use client"

import type { ReactNode, Ref, TextareaHTMLAttributes } from "react"
import { CircleAlert } from "lucide-react"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

type PitchFieldProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id"> & {
  id: string
  label: ReactNode
  error?: string
  errorId?: string
  help?: ReactNode
  /**
   * Reserved slot for the future rich-text toolbar (bold, lists…). Nothing is
   * rendered until a toolbar is passed, so today the field is a plain textarea
   * and the stored value stays plain text.
   */
  toolbar?: ReactNode
  textareaRef?: Ref<HTMLTextAreaElement>
}

/**
 * Long-text "pitch" field shared by the squad and availability forms (FORM-1).
 * Isolated on purpose: the formatting mode will plug in here without touching
 * the forms.
 */
export function PitchField({
  id,
  label,
  error,
  errorId = `${id}-error`,
  help,
  toolbar,
  textareaRef,
  className,
  ...textarea
}: PitchFieldProps) {
  const describedBy = [error ? errorId : null, help ? `${id}-help` : null].filter(Boolean).join(" ") || undefined
  return (
    <div className="flex flex-col gap-3" data-slot="pitch-field">
      <Label htmlFor={id} className="text-sm font-bold text-foreground">
        {label}
      </Label>
      <div className="flex flex-col">
        {toolbar ? (
          <div
            data-slot="pitch-toolbar"
            className="flex min-h-11 flex-wrap items-center gap-1 rounded-t-xl border border-b-0 border-border/60 bg-secondary/30 px-2"
          >
            {toolbar}
          </div>
        ) : null}
        <Textarea
          id={id}
          ref={textareaRef}
          autoComplete="off"
          autoCapitalize="sentences"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            "rounded-xl border-border/60 bg-secondary/50 text-foreground",
            toolbar && "rounded-t-none",
            error && "border-destructive",
            className,
          )}
          {...textarea}
        />
      </div>
      {error ? (
        <p id={errorId} role="alert" className="status-error flex items-center gap-2 text-sm text-destructive">
          <CircleAlert className="size-4 shrink-0" aria-hidden />
          <span>{error}</span>
        </p>
      ) : null}
      {help ? (
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {help}
        </p>
      ) : null}
    </div>
  )
}
