"use client"

import type { ReactNode } from "react"

import { useState } from "react"
import { DiscordIcon } from "@/components/brand-icons"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { SQUAD_FLAT_SURFACE } from "@/lib/squad-surface"

type JoinSquadDiscordButtonProps = {
  href: string
  /** Visible label. Without it the button stays the 44 px icon-only control. */
  label?: ReactNode
  className?: string
}

export function JoinSquadDiscordButton({ href, label, className }: JoinSquadDiscordButtonProps) {
  const [open, setOpen] = useState(false)

  function join() {
    setOpen(false)
    window.open(href, "_blank", "noopener,noreferrer")
  }

  return (
    <>
      {label ? (
        <Button
          type="button"
          className={cn("min-h-11 gap-2 rounded-xl text-base", className)}
          onClick={() => setOpen(true)}
        >
          <DiscordIcon className="size-5" />
          {label}
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className={cn(
            "size-11 shrink-0 rounded-xl border-primary/40 text-[#5865F2] hover:bg-primary/10 hover:text-[#5865F2]",
            className,
          )}
          aria-label="Join squad Discord"
          onClick={() => setOpen(true)}
        >
          <DiscordIcon className="size-5" />
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={cn("max-w-md rounded-2xl border-border bg-card p-6 shadow-none", SQUAD_FLAT_SURFACE)}>
          <DialogHeader className="text-left">
            <DialogTitle className="text-left text-base font-bold tracking-tight text-foreground">
              Join the squad Discord?
            </DialogTitle>
            <DialogDescription className="text-left text-base leading-relaxed text-muted-foreground">
              This opens the squad Discord invite in a new tab.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 rounded-xl text-base"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="button" className="min-h-11 rounded-xl text-base" onClick={join}>
              Join
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
