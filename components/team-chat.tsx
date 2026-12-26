"use client"

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { UserAvatar } from "@/components/user-avatar"
import { ChatEmojiPicker } from "@/components/chat-emoji-picker"
import { supabase } from "@/lib/supabase"
import { fetchProfilesMap } from "@/lib/profiles"
import { cn } from "@/lib/utils"
import { formatDistanceToNow } from "date-fns"
import { CircleAlert, LoaderCircle, MessageCircle, Send } from "lucide-react"
import { notifyTeamChatNewMessage } from "@/app/actions/team-actions"

const SEND_ERROR = "Message not sent. Your text is still in the box: check your connection and press Send again."
const MESSAGE_MAX_LENGTH = 1000
const GROUP_WINDOW_MS = 5 * 60 * 1000
const STICK_THRESHOLD_PX = 80

type TeamChatProps = {
  teamId: string
  currentUserId: string
  /** Fixture/demo only: skip network and seed these messages. */
  demoMessages?: ChatMessage[]
  demoMode?: boolean
  /** Message list height classes (defaults to the old fixed h-72). */
  listClassName?: string
  /** Unread messages for the "X new" badge (from getUnreadCounts). Hidden when undefined or 0. */
  unreadCount?: number
  /** True when the server count hit its cap: the badge shows "99+". */
  unreadCapped?: boolean
  /** Id of the last message currently displayed (null when the list is empty). */
  onLatestMessageChange?: (messageId: string | null) => void
  /** Realtime message from someone else (not the current user). */
  onIncomingMessage?: (messageId: string) => void
  /** Mobile squad chat tab: fill the remaining viewport and pin the composer. */
  layout?: "default" | "mobile-fill"
  composerId?: string
}

/** "X new" pill for the chat header. Renders nothing until a count above zero is passed. */
export function ChatUnreadBadge({ count, capped }: { count?: number; capped?: boolean }) {
  if (typeof count !== "number" || !Number.isFinite(count) || count <= 0) return null
  const shown = capped || count > 99 ? "99+" : String(count)
  return (
    <span
      className="inline-flex min-h-6 shrink-0 items-center rounded-full bg-pink px-3 text-base font-bold text-pink-foreground"
      aria-label={`${shown} new messages`}
    >
      {shown} new
    </span>
  )
}

export type ChatMessage = {
  id: string
  team_id: string
  sender_id: string
  content: string
  created_at: string
  sender_username: string
  sender_avatar_url: string | null
  sender_role: string | null
}

type MessageRow = {
  id: string
  team_id: string
  sender_id: string
  content: string
  created_at: string
}

function isNearBottom(el: HTMLElement): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= STICK_THRESHOLD_PX
}

function sameGroup(current: ChatMessage, previous: ChatMessage | undefined): boolean {
  if (!previous) return false
  if (previous.sender_id !== current.sender_id) return false
  const then = new Date(previous.created_at).getTime()
  const now = new Date(current.created_at).getTime()
  if (!Number.isFinite(then) || !Number.isFinite(now)) return false
  return Math.abs(now - then) <= GROUP_WINDOW_MS
}

export function TeamChat({
  teamId,
  currentUserId,
  demoMessages,
  demoMode = false,
  listClassName,
  unreadCount,
  unreadCapped,
  onLatestMessageChange,
  onIncomingMessage,
  layout = "default",
  composerId = "team-chat-message",
}: TeamChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(demoMessages ?? [])
  const onIncomingRef = useRef(onIncomingMessage)
  const onLatestRef = useRef(onLatestMessageChange)
  useEffect(() => {
    onIncomingRef.current = onIncomingMessage
    onLatestRef.current = onLatestMessageChange
  }, [onIncomingMessage, onLatestMessageChange])
  const latestMessageId = messages.length > 0 ? messages[messages.length - 1].id : null
  useEffect(() => {
    onLatestRef.current?.(latestMessageId)
  }, [latestMessageId])
  const [loading, setLoading] = useState(!demoMode)
  const [sending, setSending] = useState(false)
  const [newMessage, setNewMessage] = useState("")
  const [, setLeaderUserId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const instanceId = useId().replace(/:/g, "")
  const realtimeReloadRef = useRef(false)

  const bottomRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const composerRef = useRef<HTMLTextAreaElement | null>(null)
  const stickToBottomRef = useRef(true)
  const profilesCacheRef = useRef<Map<string, { username: string; avatar_url: string | null }>>(
    new Map(),
  )
  const rolesCacheRef = useRef<Map<string, string | null>>(new Map())

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const list = listRef.current
    if (list) {
      list.scrollTo({ top: list.scrollHeight, behavior })
      return
    }
    bottomRef.current?.scrollIntoView({ behavior, block: "end" })
  }, [])

  const handleListScroll = () => {
    const list = listRef.current
    if (!list) return
    stickToBottomRef.current = isNearBottom(list)
  }

  const buildMessageFromRow = useCallback(
    (row: MessageRow): ChatMessage => {
      const profile = profilesCacheRef.current.get(row.sender_id)
      return {
        id: row.id,
        team_id: row.team_id,
        sender_id: row.sender_id,
        content: row.content,
        created_at: row.created_at,
        sender_username: profile?.username?.trim() || "Jammer",
        sender_avatar_url: profile?.avatar_url ?? null,
        sender_role: rolesCacheRef.current.get(row.sender_id) ?? null,
      }
    },
    [],
  )

  const hydrateProfiles = useCallback(async (userIds: string[]) => {
    const missing = userIds.filter((id) => id && !profilesCacheRef.current.has(id))
    if (missing.length === 0) return
    const map = await fetchProfilesMap(missing)
    for (const [id, profile] of Object.entries(map)) {
      profilesCacheRef.current.set(id, {
        username: profile.username,
        avatar_url: profile.avatar_url,
      })
    }
  }, [])

  const hydrateRoles = useCallback(async (userIds: string[]) => {
    const missing = userIds.filter((id) => id && !rolesCacheRef.current.has(id))
    if (missing.length === 0) return
    const { data } = await supabase
      .from("team_members")
      .select("user_id, role")
      .eq("team_id", teamId)
      .in("user_id", missing)
    for (const row of data ?? []) {
      rolesCacheRef.current.set(row.user_id, row.role ?? null)
    }
  }, [teamId])

  const appendMessage = useCallback((msg: ChatMessage) => {
    setMessages((prev) => {
      if (prev.some((item) => item.id === msg.id)) return prev
      const next = [...prev, msg]
      return next.length > 50 ? next.slice(next.length - 50) : next
    })
  }, [])

  const ingestRow = useCallback(
    async (row: MessageRow, options?: { notifyIncoming?: boolean }) => {
      if (!row?.id) {
        setReloadKey((key) => key + 1)
        return
      }

      const isOwn = row.sender_id === currentUserId
      const shouldStick = stickToBottomRef.current || isOwn
      appendMessage(buildMessageFromRow(row))
      if (options?.notifyIncoming && !isOwn) onIncomingRef.current?.(row.id)
      if (shouldStick) {
        stickToBottomRef.current = true
        window.setTimeout(() => scrollToBottom(), 30)
      }

      await Promise.all([hydrateProfiles([row.sender_id]), hydrateRoles([row.sender_id])])
      const hydrated = buildMessageFromRow(row)
      setMessages((prev) =>
        prev.map((item) =>
          item.id === hydrated.id
            ? {
                ...item,
                sender_username: hydrated.sender_username,
                sender_avatar_url: hydrated.sender_avatar_url,
                sender_role: hydrated.sender_role,
              }
            : item,
        ),
      )
    },
    [
      appendMessage,
      buildMessageFromRow,
      currentUserId,
      hydrateProfiles,
      hydrateRoles,
      scrollToBottom,
    ],
  )

  useEffect(() => {
    if (demoMode) {
      setMessages(demoMessages ?? [])
      setLoading(false)
      setLoadError(false)
      stickToBottomRef.current = true
      const timer = window.setTimeout(() => scrollToBottom("auto"), 50)
      return () => window.clearTimeout(timer)
    }

    let isMounted = true

    const loadInitialMessages = async () => {
      setLoading(true)
      try {
        const [{ data: teamRow }, { data, error }] = await Promise.all([
          supabase.from("teams").select("id, user_id").eq("id", teamId).maybeSingle(),
          supabase
            .from("team_messages")
            .select("id, team_id, sender_id, content, created_at")
            .eq("team_id", teamId)
            .order("created_at", { ascending: true })
            .limit(50),
        ])

        if (teamRow?.user_id) {
          setLeaderUserId(teamRow.user_id)
        }

        if (error) {
          if (isMounted) {
            setMessages([])
            setLoadError(true)
          }
          return
        }

        const rows = (data ?? []) as MessageRow[]
        const senderIds = rows.map((row) => row.sender_id)
        await Promise.all([hydrateProfiles(senderIds), hydrateRoles(senderIds)])

        if (!isMounted) return

        const loaded = rows.map((row) => buildMessageFromRow(row))
        setMessages((prev) => {
          const loadedIds = new Set(loaded.map((item) => item.id))
          const extras = prev.filter((item) => !loadedIds.has(item.id))
          const next = [...loaded, ...extras]
          next.sort((a, b) => a.created_at.localeCompare(b.created_at))
          return next.length > 50 ? next.slice(next.length - 50) : next
        })
        setLoadError(false)
        stickToBottomRef.current = true
        window.setTimeout(() => scrollToBottom("auto"), 50)
      } catch {
        if (!isMounted) return
        setMessages([])
        setLoadError(true)
      } finally {
        if (isMounted) setLoading(false)
      }
    }

    void loadInitialMessages()

    return () => {
      isMounted = false
    }
    // leaderUserId is stored for future use; load depends on team and reload key.
  }, [teamId, buildMessageFromRow, reloadKey, demoMode, demoMessages, scrollToBottom, hydrateProfiles, hydrateRoles])

  useEffect(() => {
    if (demoMode) return

    // Desktop and mobile each mount a TeamChat. A shared topic makes the second
    // subscriber join the same Realtime channel, then the join ack sees a
    // binding mismatch and unsubscribes, so live inserts never reach the UI.
    const channel = supabase
      .channel(`team-chat-${teamId}-${instanceId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "team_messages",
          filter: `team_id=eq.${teamId}`,
        },
        (payload) => {
          void ingestRow(payload.new as MessageRow, { notifyIncoming: true })
        },
      )
      .subscribe((status) => {
        if (status !== "CHANNEL_ERROR" && status !== "TIMED_OUT") return
        if (realtimeReloadRef.current) return
        realtimeReloadRef.current = true
        setReloadKey((key) => key + 1)
      })

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [teamId, instanceId, demoMode, ingestRow])

  const insertAtCaret = (text: string) => {
    const el = composerRef.current
    const current = newMessage
    const start = el?.selectionStart ?? current.length
    const end = el?.selectionEnd ?? current.length
    const next = `${current.slice(0, start)}${text}${current.slice(end)}`.slice(0, MESSAGE_MAX_LENGTH)
    const caret = Math.min(start + text.length, MESSAGE_MAX_LENGTH)
    setNewMessage(next)
    requestAnimationFrame(() => {
      const box = composerRef.current
      if (!box) return
      box.focus()
      box.setSelectionRange(caret, caret)
    })
  }

  const submitMessage = async () => {
    const trimmed = newMessage.trim()
    if (!trimmed || !currentUserId || sending) return

    if (demoMode) {
      const now = new Date().toISOString()
      setMessages((prev) => [
        ...prev,
        {
          id: `demo-${now}`,
          team_id: teamId,
          sender_id: currentUserId,
          content: trimmed,
          created_at: now,
          sender_username: "You",
          sender_avatar_url: null,
          sender_role: null,
        },
      ])
      setNewMessage("")
      setSendError(null)
      stickToBottomRef.current = true
      window.setTimeout(() => scrollToBottom(), 30)
      return
    }

    setSending(true)
    try {
      const { data, error } = await supabase
        .from("team_messages")
        .insert({
          team_id: teamId,
          sender_id: currentUserId,
          content: trimmed,
        })
        .select("id, team_id, sender_id, content, created_at")
        .single()

      if (error) {
        setSendError(SEND_ERROR)
        return
      }

      if (data) {
        void ingestRow(data as MessageRow)
      }

      void notifyTeamChatNewMessage(teamId)
      setNewMessage("")
      setSendError(null)
      stickToBottomRef.current = true
      window.setTimeout(() => scrollToBottom(), 30)
    } catch {
      setSendError(SEND_ERROR)
    } finally {
      setSending(false)
    }
  }

  const handleSend = async (event: FormEvent) => {
    event.preventDefault()
    await submitMessage()
  }

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter") return
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.shiftKey) return
    event.preventDefault()
    void submitMessage()
  }

  const mobileFill = layout === "mobile-fill"

  return (
    <section
      aria-label="Squad chat"
      className={cn("flex min-w-0 flex-col", mobileFill ? "h-full min-h-0 gap-2" : "gap-4")}
    >
      {mobileFill ? null : (
      <div className="flex flex-row items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <MessageCircle className="size-5 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold text-foreground">Squad chat</h2>
            <p className="text-base text-muted-foreground max-lg:hidden">Chat with your squad directly here.</p>
          </div>
        </div>
        <ChatUnreadBadge count={unreadCount} capped={unreadCapped} />
      </div>
      )}
      <div className={cn("flex flex-col gap-3", mobileFill && "min-h-0 flex-1")}>
        <div
          ref={listRef}
          onScroll={handleListScroll}
          tabIndex={0}
          className={cn(
            "scroll-styled overflow-y-auto overflow-x-hidden border-y border-border/60 py-3 dark:border-white/[0.07]",
            mobileFill ? "min-h-0 flex-1" : (listClassName ?? "h-72"),
          )}
        >
          {loading ? (
            <div role="status" className="flex h-full items-center justify-center gap-2 text-base text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
              Loading chat…
            </div>
          ) : loadError ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-base text-muted-foreground" role="alert">
              <p>Couldn&apos;t load squad messages.</p>
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-xl text-base"
                onClick={() => {
                  setLoading(true)
                  setLoadError(false)
                  setReloadKey((key) => key + 1)
                }}
              >
                Retry
              </Button>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full items-center justify-center text-center text-base text-muted-foreground">
              No messages yet. Say hi to your squad!
            </div>
          ) : (
            <div role="log" aria-live="polite" aria-relevant="additions" aria-label="Squad messages" className="flex flex-col">
              {messages.map((message, index) => {
                const previous = messages[index - 1]
                const next = messages[index + 1]
                const groupedWithPrev = sameGroup(message, previous)
                const groupedWithNext = sameGroup(next ?? message, message) && next?.sender_id === message.sender_id
                const isOwn = message.sender_id === currentUserId
                const isLead = !groupedWithPrev
                const isTail = !groupedWithNext
                const timeLabel = message.created_at
                  ? formatDistanceToNow(new Date(message.created_at), { addSuffix: true })
                  : ""
                const name = isOwn ? "You" : message.sender_username

                return (
                  <div
                    key={message.id}
                    className={cn("flex w-full min-w-0 gap-2", isOwn ? "flex-row-reverse" : "flex-row", isLead ? "mt-3" : "mt-1")}
                  >
                    <div className="flex size-10 shrink-0 items-end">
                      {isTail ? (
                        <UserAvatar
                          src={message.sender_avatar_url}
                          fallbackName={message.sender_username}
                          size="xs"
                        />
                      ) : null}
                    </div>
                    <div className={cn("min-w-0 max-w-[72%] flex-1", isOwn ? "items-end" : "items-start", "flex flex-col")}>
                      {isLead ? (
                        <p className={cn("mb-1 text-base font-semibold text-foreground [overflow-wrap:anywhere]", isOwn && "text-right")}>
                          {name}
                        </p>
                      ) : null}
                      <div
                        className={cn(
                          "font-emoji min-w-0 max-w-full rounded-2xl px-3 py-2",
                          isOwn
                            ? "rounded-br-md bg-primary text-primary-foreground"
                            : "rounded-bl-md border border-border/50 bg-card text-foreground",
                          groupedWithPrev && isOwn && "rounded-tr-md",
                          groupedWithPrev && !isOwn && "rounded-tl-md",
                        )}
                      >
                        <p className="whitespace-pre-wrap break-words text-base leading-snug [overflow-wrap:anywhere]">
                          {message.content}
                        </p>
                      </div>
                      {isTail && timeLabel ? (
                        <p className={cn("mt-1 text-base text-muted-foreground", isOwn && "text-right")}>{timeLabel}</p>
                      ) : null}
                    </div>
                  </div>
                )
              })}
              <div ref={bottomRef} />
            </div>
          )}
        </div>
        <form
          onSubmit={handleSend}
          className={cn(
            "flex items-end gap-2 pt-1",
            mobileFill && "shrink-0 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))]",
          )}
        >
          <ChatEmojiPicker disabled={sending} onSelect={insertAtCaret} />
          <label htmlFor={composerId} className="sr-only">
            Write a message
          </label>
          <Textarea
            ref={composerRef}
            id={composerId}
            name="message"
            rows={1}
            autoComplete="off"
            value={newMessage}
            onChange={(event) => setNewMessage(event.target.value)}
            onKeyDown={handleComposerKeyDown}
            placeholder="Write a message…"
            className="min-h-11 max-h-40 flex-1 resize-none rounded-xl py-2.5 text-base md:text-base"
            disabled={sending}
            maxLength={MESSAGE_MAX_LENGTH}
          />
          <Button
            type="submit"
            size="icon"
            className="size-11 shrink-0 rounded-xl"
            disabled={sending || !newMessage.trim()}
            aria-label={sending ? "Sending message" : "Send message"}
          >
            {sending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
          </Button>
        </form>
        {sendError ? (
          <p role="alert" className="status-error flex items-center gap-2 text-base text-destructive">
            <CircleAlert className="size-4 shrink-0" aria-hidden />
            <span>{sendError}</span>
          </p>
        ) : null}
      </div>
    </section>
  )
}
