"use client"

import Link from "next/link"
import { useRef, type MouseEvent, type PointerEvent, type ReactNode } from "react"

const THRESHOLD_PX = 8

/**
 * A next/link that does not navigate if the pointer moved (e.g. a carousel swipe).
 * Keyboard activation is unchanged. prefetch={false}: it links squad cards (USAGE-2).
 */
export function ClickUnlessDragLink({
  href,
  className,
  "aria-label": ariaLabel,
  children,
}: {
  href: string
  className?: string
  "aria-label": string
  children?: ReactNode
}) {
  const start = useRef<{ x: number; y: number } | null>(null)
  const onPointerDown = (event: PointerEvent<HTMLAnchorElement>) => {
    start.current = { x: event.clientX, y: event.clientY }
  }
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    const origin = start.current
    start.current = null
    if (!origin) return
    const dx = event.clientX - origin.x
    const dy = event.clientY - origin.y
    if (Math.hypot(dx, dy) > THRESHOLD_PX) event.preventDefault()
  }
  return (
    <Link prefetch={false} href={href} aria-label={ariaLabel} className={className} onPointerDown={onPointerDown} onClick={onClick}>
      {children}
    </Link>
  )
}
