import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { isValidCronAuthHeader } from "@/lib/cron-auth"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

function toIsoDate(value: string): string {
  const d = new Date(value)
  if (!Number.isFinite(d.getTime())) return value
  return d.toISOString().slice(0, 10)
}

function isMissingTableError(error: { code?: string | null; message?: string | null } | null): boolean {
  if (!error) return false
  const code = (error.code ?? "").toUpperCase()
  const msg = (error.message ?? "").toLowerCase()
  return code === "42P01" || code === "PGRST205" || msg.includes("does not exist") || msg.includes("could not find the table")
}

type BookmarkReminderRow = {
  id: string
  user_id: string
  jam_slug: string
  jam_title: string
  starts_at: string
  reminder_7d: boolean
  reminder_1d: boolean
  reminded_7d_at: string | null
  reminded_1d_at: string | null
}

/**
 * Daily cron:
 * 1) Existing broadcast: in-app notifications for external_jams starting in 7..8 days.
 * 2) S9 bookmarks: personal 1-day (now..+36h) and 7-day (+36h..+8d) reminders.
 *    A bookmark added within 36h of start receives the 1-day reminder only (no duplicate burst).
 * Auth header required: Authorization: Bearer <CRON_SECRET>
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 500 })
  }

  const auth = request.headers.get("authorization")
  if (!isValidCronAuthHeader(auth, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const admin = createAdminClient()
  const now = new Date()
  const nowIso = now.toISOString()

  // 1) Existing external_jams 7-day broadcast
  const windowStart = new Date(now.getTime() + 7 * DAY_MS).toISOString()
  const windowEnd = new Date(now.getTime() + 8 * DAY_MS).toISOString()

  const { data: jams, error: jamsError } = await admin
    .from("external_jams")
    .select("id, title, starts_at")
    .not("starts_at", "is", null)
    .gte("starts_at", windowStart)
    .lt("starts_at", windowEnd)
    .order("starts_at", { ascending: true })

  if (jamsError) {
    return NextResponse.json({ error: jamsError.message }, { status: 500 })
  }

  let broadcastInserted = 0
  let broadcastUsers = 0
  const externalJamsCount = jams?.length ?? 0

  if (jams && jams.length > 0) {
    const { data: profiles, error: profilesError } = await admin
      .from("profiles")
      .select("id")
      .eq("has_completed_onboarding", true)

    if (profilesError) {
      return NextResponse.json({ error: profilesError.message }, { status: 500 })
    }

    const users = (profiles ?? []).map((profile) => profile.id).filter(Boolean)
    broadcastUsers = users.length
    if (users.length > 0) {
      const notifications = []
      for (const jam of jams) {
        const jamTitle = (jam.title ?? "a new jam").trim() || "a new jam"
        const startsAt = jam.starts_at as string
        const message = `${jamTitle} starts in 7 days (${toIsoDate(startsAt)}).`
        for (const userId of users) {
          notifications.push({
            user_id: userId,
            type: "jam_reminder",
            message,
            link: "/teams",
          })
        }
      }

      const { error: insertError } = await admin.from("notifications").insert(notifications)
      if (insertError) {
        return NextResponse.json({ error: insertError.message }, { status: 500 })
      }
      broadcastInserted = notifications.length
    }
  }

  // 2) S9 personal jam_bookmarks reminders (1-day: now..+36h, 7-day: +36h..+8d)
  const oneDayCutoffIso = new Date(now.getTime() + 36 * HOUR_MS).toISOString()
  const sevenDayCutoffIso = new Date(now.getTime() + 8 * DAY_MS).toISOString()

  let bookmarksReminded1d = 0
  let bookmarksReminded7d = 0
  let bookmarksSkippedMissingTable = false

  const { data: candidateBookmarks, error: bmError } = await admin
    .from("jam_bookmarks")
    .select("id, user_id, jam_slug, jam_title, starts_at, reminder_7d, reminder_1d, reminded_7d_at, reminded_1d_at")
    .not("starts_at", "is", null)
    .gt("starts_at", nowIso)
    .lte("starts_at", sevenDayCutoffIso)

  if (bmError) {
    if (isMissingTableError(bmError)) {
      bookmarksSkippedMissingTable = true
    } else {
      return NextResponse.json({ error: bmError.message }, { status: 500 })
    }
  } else if (candidateBookmarks && candidateBookmarks.length > 0) {
    const oneDayCutoffMs = Date.parse(oneDayCutoffIso)
    for (const row of candidateBookmarks as BookmarkReminderRow[]) {
      const startMs = Date.parse(row.starts_at)
      if (!Number.isFinite(startMs)) continue

      const isOneDayWindow = startMs <= oneDayCutoffMs
      const jamTitle = row.jam_title.trim() || "Your bookmarked jam"
      const link = `/jams/${row.jam_slug}`

      if (isOneDayWindow && row.reminder_1d && !row.reminded_1d_at) {
        // Reserve atomically first (at-most-once delivery across concurrent runs).
        const { data: reserved, error: reserveErr } = await admin
          .from("jam_bookmarks")
          .update({ reminded_1d_at: nowIso })
          .eq("id", row.id)
          .is("reminded_1d_at", null)
          .select("id")
          .maybeSingle()

        if (reserveErr) {
          console.error("[cron:jam-reminders] reserve 1d failed", {
            code: reserveErr.code ?? null,
            message: reserveErr.message ?? null,
          })
          continue
        }
        if (!reserved) continue

        const { error: nErr } = await admin.from("notifications").insert({
          user_id: row.user_id,
          type: "jam_reminder",
          message: `${jamTitle} starts tomorrow (${toIsoDate(row.starts_at)}).`,
          link,
        })
        if (nErr) {
          console.error("[cron:jam-reminders] notify 1d failed", {
            code: nErr.code ?? null,
            message: nErr.message ?? null,
          })
          continue
        }
        bookmarksReminded1d++
      } else if (!isOneDayWindow && row.reminder_7d && !row.reminded_7d_at) {
        // Reserve atomically first (at-most-once delivery across concurrent runs).
        const { data: reserved, error: reserveErr } = await admin
          .from("jam_bookmarks")
          .update({ reminded_7d_at: nowIso })
          .eq("id", row.id)
          .is("reminded_7d_at", null)
          .select("id")
          .maybeSingle()

        if (reserveErr) {
          console.error("[cron:jam-reminders] reserve 7d failed", {
            code: reserveErr.code ?? null,
            message: reserveErr.message ?? null,
          })
          continue
        }
        if (!reserved) continue

        const { error: nErr } = await admin.from("notifications").insert({
          user_id: row.user_id,
          type: "jam_reminder",
          message: `${jamTitle} starts in less than a week (${toIsoDate(row.starts_at)}).`,
          link,
        })
        if (nErr) {
          console.error("[cron:jam-reminders] notify 7d failed", {
            code: nErr.code ?? null,
            message: nErr.message ?? null,
          })
          continue
        }
        bookmarksReminded7d++
      }
    }
  }

  return NextResponse.json({
    ok: true,
    jams: externalJamsCount,
    users: broadcastUsers,
    inserted: broadcastInserted,
    bookmarks: {
      reminded1d: bookmarksReminded1d,
      reminded7d: bookmarksReminded7d,
      skippedMissingTable: bookmarksSkippedMissingTable,
    },
  })
}
