import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { HomeV4 } from "@/components/home/home-v4"
import { getCurrentUser } from "@/lib/supabase/get-current-user"

export const metadata: Metadata = {
  title: "Home",
  robots: { index: false, follow: false },
}

/**
 * INT-7: v4 signed-in home. Served on `/` for signed-in visitors: the proxy rewrites `/` to this
 * route (the URL stays `/`), so the (app) layout wraps it in the signed-in shell. Signed-out visitors
 * who open /home directly are sent to the public page.
 */
export default async function SignedInHomePage() {
  const user = await getCurrentUser()
  if (!user) redirect("/")
  return <HomeV4 />
}
