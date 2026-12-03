"use client"

import { useCallback, useRef, type ReactNode } from "react"
import * as TooltipPrimitive from "@radix-ui/react-tooltip"
import { Coffee, Heart } from "lucide-react"
import Link from "next/link"
import { FacebookIcon, LinkedInIcon, RedditIcon, XIcon } from "@/components/brand-icons"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { TooltipContent } from "@/components/ui/tooltip"
import {
  BUY_ME_A_COFFEE_URL,
  SUPPORT_POPOVER_BODY,
  SUPPORT_POPOVER_HEADING,
  SUPPORT_POPOVER_TITLE,
  buildFacebookShareUrl,
  buildJamSquadTwitterIntentUrl,
  buildLinkedInShareUrl,
  buildRedditSubmitUrl,
  getShareableSiteUrl,
} from "@/lib/support-project"
import { cn } from "@/lib/utils"

function openShareUrl(url: string) {
  window.open(url, "_blank", "noopener,noreferrer")
}

function SocialShareButton({
  tooltip,
  onClick,
  className,
  children,
}: {
  tooltip: string
  onClick: () => void
  className?: string
  children: ReactNode
}) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn(
            "size-11 shrink-0 rounded-xl text-muted-foreground transition-colors",
            className,
          )}
          onClick={onClick}
          aria-label={tooltip}
        >
          {children}
        </Button>
      </TooltipPrimitive.Trigger>
      <TooltipContent side="bottom" sideOffset={4} className="z-(--z-popover-top) max-w-[14rem] text-xs">
        {tooltip}
      </TooltipContent>
    </TooltipPrimitive.Root>
  )
}

export function SupportNavbarPopover({ className }: { className?: string }) {
  const openedWithKeyboard = useRef(false)

  const shareOnX = useCallback(() => {
    openShareUrl(buildJamSquadTwitterIntentUrl(getShareableSiteUrl()))
  }, [])

  const shareOnReddit = useCallback(() => {
    openShareUrl(buildRedditSubmitUrl(getShareableSiteUrl()))
  }, [])

  const shareOnFacebook = useCallback(() => {
    openShareUrl(buildFacebookShareUrl(getShareableSiteUrl()))
  }, [])

  const shareOnLinkedIn = useCallback(() => {
    openShareUrl(buildLinkedInShareUrl(getShareableSiteUrl()))
  }, [])

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn(
            "rounded-xl text-pink hover:bg-muted hover:text-pink",
            className,
          )}
          aria-label="Support GameJamCrew"
          onPointerDown={() => {
            openedWithKeyboard.current = false
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") openedWithKeyboard.current = true
          }}
        >
          <Heart className="size-4 fill-current opacity-90" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        onOpenAutoFocus={(e) => {
          if (!openedWithKeyboard.current) e.preventDefault()
        }}
        className={cn(
          "w-[min(100vw-2rem,22rem)] max-w-[22rem] rounded-2xl border border-border bg-card p-4 shadow-[3px_3px_0_0_var(--neo-shadow)]",
        )}
      >
        <div className="relative space-y-3">
          <div className="space-y-2">
            <h2 className="text-base font-bold tracking-tight text-foreground">{SUPPORT_POPOVER_TITLE}</h2>
            <p className="text-sm font-semibold leading-snug text-foreground">{SUPPORT_POPOVER_HEADING}</p>
            <p className="text-sm leading-relaxed text-muted-foreground">{SUPPORT_POPOVER_BODY}</p>
          </div>
          <Button
            asChild
            className="h-10 w-full rounded-xl bg-[#FFDD00] font-semibold text-[#0d0d0d] shadow-[3px_3px_0_0_var(--neo-shadow)] hover:bg-[#ffea4d]"
          >
            <Link href={BUY_ME_A_COFFEE_URL} target="_blank" rel="noopener noreferrer">
              <Coffee className="size-4" aria-hidden />
              Buy me a coffee
            <span className="sr-only"> (opens in a new tab)</span></Link>
          </Button>

          <div className="space-y-2 border-t border-border/40 pt-3">
            <p className="text-xs font-semibold tracking-tight text-muted-foreground">Spread the word</p>
            <TooltipPrimitive.Provider delayDuration={350} skipDelayDuration={200}>
              <div className="flex flex-row flex-wrap items-center justify-center gap-2">
              <SocialShareButton
                tooltip="Share on X (Twitter) with a pre-filled post about JamSquad"
                onClick={shareOnX}
                className="hover:bg-muted hover:text-foreground"
              >
                <XIcon className="size-5" aria-hidden />
              </SocialShareButton>
              <SocialShareButton
                tooltip="Submit to Reddit with title and link to this site"
                onClick={shareOnReddit}
                className="hover:bg-[#FF4500]/15 hover:text-[#FF4500]"
              >
                <RedditIcon className="size-5" />
              </SocialShareButton>
              <SocialShareButton
                tooltip="Share this page on Facebook"
                onClick={shareOnFacebook}
                className="hover:bg-[#1877F2]/15 hover:text-[#1877F2]"
              >
                <FacebookIcon className="size-5" aria-hidden />
              </SocialShareButton>
              <SocialShareButton
                tooltip="Share on LinkedIn (opens LinkedIn share dialog)"
                onClick={shareOnLinkedIn}
                className="hover:bg-[#0A66C2]/15 hover:text-[#0A66C2]"
              >
                <LinkedInIcon className="size-5" aria-hidden />
              </SocialShareButton>
              </div>
            </TooltipPrimitive.Provider>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
