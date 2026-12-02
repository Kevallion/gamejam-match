"use client"

import { useEffect, useRef } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { AuthForm } from "@/components/auth-form"
import type { AuthOtpPurpose } from "@/lib/auth-otp"

export interface AuthModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Path to return to after sign-in (defaults to /dashboard). */
  next?: string
  initialMode?: AuthOtpPurpose
}

export function AuthModal({
  open,
  onOpenChange,
  next,
  initialMode = "signin",
}: AuthModalProps) {
  // DS-21 #03: remember the control that opened the modal and give focus back to it on close.
  const lastFocused = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (open) return
    const track = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement) lastFocused.current = e.target
    }
    document.addEventListener("focusin", track)
    return () => document.removeEventListener("focusin", track)
  }, [open])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          const target = lastFocused.current?.isConnected
            ? lastFocused.current
            : document.querySelector<HTMLElement>("[data-auth-trigger]")
          if (target) {
            event.preventDefault()
            target.focus()
          }
        }}
        className="w-[calc(100%-2rem)] max-w-sm max-h-[80vh] rounded-2xl border border-border bg-card p-0 shadow-[3px_3px_0_0_var(--neo-shadow)] overflow-y-auto sm:max-w-sm sm:max-h-[90vh]">
        <DialogHeader className="sr-only">
          <DialogTitle>Sign in or create a GameJamCrew account</DialogTitle>
          <DialogDescription>Choose how you want to continue with Discord, Google, or email.</DialogDescription>
        </DialogHeader>
        {open ? <AuthForm key={initialMode} initialMode={initialMode} next={next} /> : null}
      </DialogContent>
    </Dialog>
  )
}