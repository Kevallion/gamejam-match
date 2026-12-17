import { Heart, MessageSquareText } from "lucide-react"
import Link from "next/link"
import { InstagramIcon, LinkedInIcon, XIcon } from "@/components/brand-icons"
import { cn } from "@/lib/utils"
import { CookieSettingsButton } from "@/components/consent/cookie-settings-button"

const SOCIAL_CLASS =
  "inline-grid size-11 place-items-center rounded-lg text-muted-foreground transition-colors hover:text-teal motion-reduce:transition-none"
const LINK_CLASS =
  "inline-flex min-h-11 items-center rounded-lg font-bold text-muted-foreground transition-colors hover:text-foreground motion-reduce:transition-none"

type FooterProps = {
  tagline?: string
  className?: string
}

/**
 * INT-7: v4 footer (public page PUB-v4.1). Thin top border, no shadow, 16 px text, 44 px targets.
 * Links: How it works, Legal notice, Privacy, Explore, plus the cookie settings, feedback and socials.
 */
export function Footer({ tagline, className }: FooterProps) {
  return (
    <footer className={cn("shrink-0 border-t border-border bg-background", className)}>
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-6 pb-8 pt-6 max-[900px]:px-4 max-[900px]:pb-6 max-[900px]:pt-4 min-[901px]:flex-row min-[901px]:items-center min-[901px]:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-0 text-base">
            <Link href="/showcase" className={LINK_CLASS}>
              How it works
            </Link>
            <Link href="/legal" className={LINK_CLASS}>
              Legal notice
            </Link>
            <Link href="/privacy" className={LINK_CLASS}>
              Privacy
            </Link>
            <Link href="/teams" className={LINK_CLASS}>
              Explore
            </Link>
            <CookieSettingsButton className="inline-flex min-h-11 items-center text-base font-bold" />
            <a
              href="https://docs.google.com/forms/d/e/1FAIpQLSfPFN9Y_zYZSld-6EEO3ybmPpflPWvTVaF5Le7ooxlIe9a09g/viewform?usp=dialog"
              target="_blank"
              rel="noopener noreferrer"
              className={cn(LINK_CLASS, "gap-2")}
            >
              <MessageSquareText className="size-4" aria-hidden />
              Feedback
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </nav>
          {tagline ? <p className="text-base text-muted-foreground">{tagline}</p> : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="inline-flex items-center gap-2 text-base text-muted-foreground">
            Made with
            <Heart className="size-4 text-pink" aria-label="love" role="img" />
            by a fellow jammer
          </p>
          <div className="flex items-center gap-1">
            <a
              href="https://www.instagram.com/gamejamcrew/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GameJamCrew on Instagram (opens in a new tab)"
              className={SOCIAL_CLASS}
            >
              <InstagramIcon className="size-5" aria-hidden />
            </a>
            <a
              href="https://x.com/GameJamCrew"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GameJamCrew on X (opens in a new tab)"
              className={SOCIAL_CLASS}
            >
              <XIcon className="size-5" aria-hidden />
            </a>
            <a
              href="https://www.linkedin.com/company/gamejamcrew"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GameJamCrew on LinkedIn (opens in a new tab)"
              className={SOCIAL_CLASS}
            >
              <LinkedInIcon className="size-5" aria-hidden />
            </a>
          </div>
        </div>
      </div>
    </footer>
  )
}
