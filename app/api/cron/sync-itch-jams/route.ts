import { NextResponse } from "next/server"
import { isCronRequestAuthorized } from "@/lib/cron-auth"
import { runItchJamsSync } from "@/lib/itch-jam-sync"

export const dynamic = "force-dynamic"
export const maxDuration = 60

/**
 * Scheduled job: refresh external_jams from itch.io (SEC-5).
 * Auth header required: Authorization: Bearer <CRON_SECRET>
 * (Vercel Cron sends it automatically when CRON_SECRET is configured.)
 */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 500 })
  }
  if (!isCronRequestAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const result = await runItchJamsSync()
  return NextResponse.json(result, { status: result.success ? 200 : 502 })
}