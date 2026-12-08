/**
 * Import a single jam by itch.io URL: fetch HTML, extract Open Graph title/image, upsert into external_jams.
 * POST /api/jams/import-by-url
 * Body: { url: string } e.g. { "url": "https://itch.io/jam/ludum-dare-55" }
 *
 * SEC-5: a signed-in user is required (session from the cookies, 401 otherwise)
 * and the URL is validated strictly (itch.io only, no redirects followed).
 */

import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { importItchJamByUrl } from "@/lib/itch-jam-import"

export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return NextResponse.json({ success: false, error: "You must be signed in." }, { status: 401 })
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
