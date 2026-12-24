"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import {
  listMyJamBookmarks,
  toggleJamBookmark,
  updateJamBookmarkReminders,
} from "@/app/actions/jam-bookmark-actions"
import type { JamBookmarkRow } from "@/lib/jam-bookmarks-schema"
import { toSafeExternalUrl } from "@/lib/safe-url"

export type JamBookmarkTarget = {
  slug: string
  title: string
  starts_at?: string | null
  ends_at?: string | null
  url?: string | null
}

export type JamBookmarksAuthState = "loading" | "signed_in" | "signed_out"

export type UseJamBookmarksOptions = {
  /** Optional static initial bookmarks (e.g. for local visual verification fixtures). */
  initialBookmarks?: JamBookmarkRow[]
  /** When true, mutates local state only without calling server actions. */
  demoMode?: boolean
}

export function useJamBookmarks(options?: UseJamBookmarksOptions) {
  const demoMode = options?.demoMode === true
  const [authState, setAuthState] = useState<JamBookmarksAuthState>(
    demoMode ? "signed_in" : "loading",
  )
  const [bookmarks, setBookmarks] = useState<JamBookmarkRow[]>(
    () => options?.initialBookmarks ?? [],
  )
  const [pendingSlugs, setPendingSlugs] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    if (demoMode) return
    let cancelled = false
    listMyJamBookmarks()
      .then((res) => {
        if (cancelled) return
        if (res.success) {
          setBookmarks(res.bookmarks)
          setAuthState("signed_in")
        } else {
          setBookmarks([])
          setAuthState("signed_out")
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBookmarks([])
          setAuthState("signed_out")
        }
      })
    return () => {
      cancelled = true
    }
  }, [demoMode])

  const bookmarksBySlug = useMemo(() => {
    const map = new Map<string, JamBookmarkRow>()
    for (const row of bookmarks) {
      map.set(row.jam_slug.toLowerCase(), row)
    }
    return map
  }, [bookmarks])

  const getBookmark = useCallback(
    (slug: string | null | undefined): JamBookmarkRow | null => {
      const key = slug?.trim().toLowerCase()
      if (!key) return null
      return bookmarksBySlug.get(key) ?? null
    },
    [bookmarksBySlug],
  )

  const toggleBookmark = useCallback(
    async (
      target: JamBookmarkTarget,
    ): Promise<{ ok: true; bookmarked: boolean } | { ok: false; needsAuth?: boolean; error: string }> => {
      const slug = target.slug.trim()
      if (!slug) return { ok: false, error: "Invalid jam slug." }
      const key = slug.toLowerCase()

      if (demoMode) {
        const existing = bookmarksBySlug.get(key)
        if (existing) {
          setBookmarks((prev) => prev.filter((b) => b.jam_slug.toLowerCase() !== key))
          return { ok: true, bookmarked: false }
        }
        const synthetic: JamBookmarkRow = {
          id: `demo-${key}`,
          user_id: "demo-user",
          jam_slug: slug,
          jam_title: target.title.trim() || "Untitled jam",
          starts_at: target.starts_at ?? null,
          end_at: target.ends_at ?? null,
          jam_url: toSafeExternalUrl(target.url ?? null),
          reminder_7d: true,
          reminder_1d: true,
          reminded_7d_at: null,
          reminded_1d_at: null,
          created_at: new Date().toISOString(),
        }
        setBookmarks((prev) => [synthetic, ...prev])
        return { ok: true, bookmarked: true }
      }

      if (authState === "signed_out") {
        return { ok: false, needsAuth: true, error: "Sign in to save jams and reminders." }
      }

      setPendingSlugs((prev) => {
        const next = new Set(prev)
        next.add(key)
        return next
      })
      try {
        const res = await toggleJamBookmark({
          jamSlug: slug,
          jamTitle: target.title.trim() || "Untitled jam",
          startsAt: target.starts_at ?? null,
          endAt: target.ends_at ?? null,
          jamUrl: toSafeExternalUrl(target.url ?? null),
        })
        if (!res.success) {
          const needsAuth = /sign in/i.test(res.error)
          if (needsAuth) setAuthState("signed_out")
          else toast.error(res.error)
          return { ok: false, needsAuth, error: res.error }
        }
        setAuthState("signed_in")
        if (res.bookmarked) {
          setBookmarks((prev) => [
            res.bookmark,
            ...prev.filter((b) => b.jam_slug.toLowerCase() !== key),
          ])
          toast.success("Jam saved")
          return { ok: true, bookmarked: true }
        }
        setBookmarks((prev) => prev.filter((b) => b.jam_slug.toLowerCase() !== key))
        toast.success("Removed from saved jams")
        return { ok: true, bookmarked: false }
      } finally {
        setPendingSlugs((prev) => {
          const next = new Set(prev)
          next.delete(key)
          return next
        })
      }
    },
    [authState, bookmarksBySlug, demoMode],
  )

  const updateReminders = useCallback(
    async (
      slug: string,
      patch: { reminder7d?: boolean; reminder1d?: boolean },
    ): Promise<{ ok: true; bookmark: JamBookmarkRow } | { ok: false; error: string }> => {
      const key = slug.trim().toLowerCase()
      if (!key) return { ok: false, error: "Invalid jam slug." }

      if (demoMode) {
        let updated: JamBookmarkRow | null = null
        setBookmarks((prev) =>
          prev.map((row) => {
            if (row.jam_slug.toLowerCase() !== key) return row
            updated = {
              ...row,
              reminder_7d: patch.reminder7d ?? row.reminder_7d,
              reminder_1d: patch.reminder1d ?? row.reminder_1d,
            }
            return updated
          }),
        )
        if (!updated) return { ok: false, error: "Save this jam before changing reminders." }
        return { ok: true, bookmark: updated }
      }

      setPendingSlugs((prev) => {
        const next = new Set(prev)
        next.add(key)
        return next
      })
      try {
        const res = await updateJamBookmarkReminders({
          jamSlug: slug.trim(),
          reminder7d: patch.reminder7d,
          reminder1d: patch.reminder1d,
        })
        if (!res.success) {
          toast.error(res.error)
          return { ok: false, error: res.error }
        }
        setBookmarks((prev) =>
          prev.map((row) => (row.jam_slug.toLowerCase() === key ? res.bookmark : row)),
        )
        return { ok: true, bookmark: res.bookmark }
      } finally {
        setPendingSlugs((prev) => {
          const next = new Set(prev)
          next.delete(key)
          return next
        })
      }
    },
    [demoMode],
  )

  return {
    authState,
    bookmarks,
    bookmarksBySlug,
    savedCount: bookmarks.length,
    pendingSlugs,
    getBookmark,
    toggleBookmark,
    updateReminders,
  }
}
