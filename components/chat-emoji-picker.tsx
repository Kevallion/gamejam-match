"use client"

import { useState } from "react"
import { Smile } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

/** Curated in-repo set (no extra package). Common reactions and jam-friendly symbols. */
export const CHAT_EMOJI_GRID: readonly string[] = [
  "😀", "😃", "😄", "😁", "😆", "😅", "😂", "😊",
  "🙂", "😉", "😍", "🤩", "😘", "😋", "😜", "🤗",
  "🤔", "🤨", "😐", "😏", "😢", "😭", "😤", "😡",
  "🤯", "😴", "🤠", "🥳", "😎", "🤓", "😺", "🙌",
  "👍", "👎", "👏", "🤝", "✌️", "🤞", "👋", "🙏",
  "💪", "🫶", "❤️", "🔥", "⭐", "✨", "🎉", "🎊",
  "💯", "🚀", "🎮", "🕹️", "💻", "🎨", "🧠", "💡",
  "⚡", "🌙", "☀️", "✅", "❌", "⚠️", "🎯", "🏆",
]

type ChatEmojiPickerProps = {
  disabled?: boolean
  onSelect: (emoji: string) => void
}

export function ChatEmojiPicker({ disabled, onSelect }: ChatEmojiPickerProps) {
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 shrink-0 rounded-xl"
          disabled={disabled}
          aria-label="Add emoji"
          aria-haspopup="dialog"
          aria-expanded={open}
        >
          <Smile className="size-5" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        className="w-[min(100vw-2rem,20.5rem)] rounded-xl border-border/60 p-2"
        aria-label="Emoji picker"
      >
        <div className="grid grid-cols-6 gap-1 min-[380px]:grid-cols-8">
          {CHAT_EMOJI_GRID.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className={cn(
                "font-emoji flex size-11 items-center justify-center rounded-xl text-xl leading-none",
                "text-foreground transition-colors hover:bg-secondary focus-visible:outline-none",
                "focus-visible:ring-2 focus-visible:ring-ring/50",
              )}
              aria-label={`Insert ${emoji}`}
              onClick={() => {
                onSelect(emoji)
                setOpen(false)
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
