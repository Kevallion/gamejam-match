"use client"

import { MessageSquareText } from "lucide-react"
import { usePathname } from "next/navigation"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

export const FEEDBACK_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSfPFN9Y_zYZSld-6EEO3ybmPpflPWvTVaF5Le7ooxlIe9a09g/viewform?usp=dialog"

export function FeedbackButton() {
  const pathname = usePathname()
  // Floating feedback lives in Me hub / app sidebar on the dashboard shell.
  // Below md the button is hidden, as in prod: it covered the action button of list cards, and the
  // same link stays one tap away in the More tab (Me hub) and in the mobile menu.
  // Keep it on create flows — those pages use Navbar only (no Me hub).
  if (pathname?.startsWith("/dashboard")) {
    return null
  }

  return (
    <aside className="feedback-fab fixed z-50 hidden md:block" aria-label="Feedback">
      <Tooltip delayDuration={300}>
        <TooltipTrigger asChild>
          <a
            href={FEEDBACK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground shadow-[3px_3px_0_0_var(--neo-shadow)] ring-1 ring-border/40 transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            aria-label="Report a bug / Suggestion (opens in a new tab)"
          >
            <MessageSquareText className="size-5" aria-hidden="true" />
          </a>
        </TooltipTrigger>
        <TooltipContent side="left" sideOffset={10}>
          Report a bug / Suggestion
        </TooltipContent>
      </Tooltip>
    </aside>
  )
}
