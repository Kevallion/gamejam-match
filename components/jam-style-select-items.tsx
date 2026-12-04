"use client"

import { useEffect, useState } from "react"
import { SelectItem } from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { TagMark } from "@/components/tag-icon"
import { JAM_STYLE_OPTIONS } from "@/lib/constants"

/** True when the device can hover (desktop / trackpad). False on touch-first phones. */
function useFinePointer() {
  const [fine, setFine] = useState(false)
  useEffect(() => {
    const media = window.matchMedia("(pointer: fine)")
    const sync = () => setFine(media.matches)
    sync()
    media.addEventListener("change", sync)
    return () => media.removeEventListener("change", sync)
  }, [])
  return fine
}

function JamStyleSelectItem({
  option,
  finePointer,
}: {
  option: (typeof JAM_STYLE_OPTIONS)[number]
  finePointer: boolean
}) {
  const [hintOpen, setHintOpen] = useState(false)
  const row = (
    <span className="flex min-w-0 items-center gap-2">
      <TagMark kind="style" value={option.value} size="xs" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{option.label}</span>
    </span>
  )

  return (
    <SelectItem
      value={option.value}
      className="max-w-full"
      onPointerEnter={() => finePointer && setHintOpen(true)}
      onPointerLeave={() => setHintOpen(false)}
      onFocus={() => finePointer && setHintOpen(true)}
      onBlur={() => setHintOpen(false)}
    >
      {finePointer ? (
        <Tooltip open={finePointer && hintOpen} delayDuration={0}>
          <TooltipTrigger asChild>{row}</TooltipTrigger>
          <TooltipContent
            side="right"
            sideOffset={8}
            className="pointer-events-none max-w-64 text-base leading-relaxed"
          >
            {option.description}
          </TooltipContent>
        </Tooltip>
      ) : (
        row
      )}
    </SelectItem>
  )
}

/** Icon + label for every Jam style option. Description is a desktop tooltip only (hover and keyboard focus). */
export function JamStyleSelectItems() {
  const finePointer = useFinePointer()
  return (
    <>
      {JAM_STYLE_OPTIONS.map((option) => (
        <JamStyleSelectItem key={option.value} option={option} finePointer={finePointer} />
      ))}
    </>
  )
}
