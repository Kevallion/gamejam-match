"use client"

import { useCallback, useState } from "react"
import Image from "next/image"
import { cn } from "@/lib/utils"

const sizeMap = { xs: 40, sm: 32, md: 48, lg: 56 } as const

/** Convert DiceBear SVG URL to PNG for next/image optimization */
function toOptimizedAvatarUrl(url: string): string {
  if (url.includes("api.dicebear.com") && url.includes("/svg")) {
    return url.replace("/svg", "/png")
  }
  return url
}

export interface OptimizedAvatarProps {
  src: string
  alt: string
  size?: "xs" | "sm" | "md" | "lg"
  className?: string
  fallback?: React.ReactNode
  /** "eager" for small sets that are on screen as soon as they mount (avatar picker dialog). */
  loading?: "eager" | "lazy"
}

/**
 * Avatar using next/image for optimization (WebP/AVIF, caching, no CLS).
 * Supports Discord CDN and DiceBear (converted to PNG).
 */
export function OptimizedAvatar({
  src,
  alt,
  size = "md",
  className,
  fallback,
  loading,
}: OptimizedAvatarProps) {
  const [error, setError] = useState(false)
  const [loaded, setLoaded] = useState(false)
  // A cached image can be complete before React attaches onLoad, so check the element on mount too.
  const checkComplete = useCallback((node: HTMLImageElement | null) => {
    if (node?.complete && node.naturalWidth > 0) setLoaded(true)
  }, [])
  const px = sizeMap[size]
  const optimizedSrc = toOptimizedAvatarUrl(src)
  const needsUnoptimized =
    src.startsWith("data:") || (!src.includes("cdn.discordapp.com") && !src.includes("api.dicebear.com"))

  if (error || !src) {
    return (
      <div
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-bold text-secondary-foreground ring-2 ring-border/60",
          size === "xs" && "size-10",
          size === "sm" && "size-8",
          size === "md" && "size-12",
          size === "lg" && "size-14",
          className
        )}
      >
        {fallback ?? "?"}
      </div>
    )
  }

  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden rounded-full ring-2 ring-border/60",
        size === "xs" && "size-10",
        size === "sm" && "size-8",
        size === "md" && "size-12",
        size === "lg" && "size-14",
        className
      )}
    >
      {/* Placeholder under the image: initials stay visible until the image has loaded, so a slow
          or lazy image never leaves an empty circle. */}
      {!loaded ? (
        <span aria-hidden className="absolute inset-0 flex items-center justify-center bg-secondary text-sm font-bold text-secondary-foreground">
          {fallback ?? "?"}
        </span>
      ) : null}
      <Image
        src={optimizedSrc}
        alt={alt}
        fill
        sizes="96px"
        loading={loading}
        ref={checkComplete}
        className={cn("object-cover object-center", !loaded && "opacity-0")}
        unoptimized={needsUnoptimized}
        onLoad={() => setLoaded(true)}
        onError={() => setError(true)}
      />
    </div>
  )
}
