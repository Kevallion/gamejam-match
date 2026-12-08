/**
 * Import a jam from an Itch.io URL: fetch HTML, extract OG + JSON-LD dates, upsert into external_jams.
 * POST /api/import-jam
 * Body: { url: string }
 *
 * SEC-6: nothing in the app calls this route (the UI uses the server action
 * importJamByUrl, and POST /api/jams/import-by-url requires a signed-in user).
 * It is kept for server-side / manual use only and now requires
 * `Authorization: Bearer <CRON_SECRET>`. The URL is validated strictly
 * (https, itch.io / www.itch.io, /jam/<slug>, no credentials/port/query/fragment)
 * and fetched without following redirects (shared lib/itch-jam-import.ts).
 */

import { NextResponse } from "next/server"
import { isCronRequestAuthorized } from "@/lib/cron-auth"
import { importItchJamByUrl } from "@/lib/itch-jam-import"

export async function POST(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ success: false, error: "CRON_SECRET is not configured." }, { status: 500 })
  }
  if (!isCronRequestAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 })
  }

  let body: { url?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid JSON body. Send { \"url\": \"https://itch.io/jam/...\" }" },
      { status: 400 },
    )
  }

  const result = await importItchJamByUrl(body?.url)
  if (!result.success) {
    return NextResponse.json({ success: false, error: result.error }, { status: result.status })
  }
  return NextResponse.json({ success: true, jam: result.jam })
}