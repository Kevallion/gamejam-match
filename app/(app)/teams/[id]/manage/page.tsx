import { notFound, redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { decideManageAccess } from "@/lib/manage-access"
import TeamManageClient from "./manage-client"

type ManageTeamPageProps = {
  params: Promise<{ id: string }>
}

/**
 * Server-side guard for the squad management page (U2-3). The UI itself is a client
 * component (manage-client.tsx); nothing of it is rendered or sent unless the verified
 * session user owns the squad.
 */
export default async function ManageTeamPage({ params }: ManageTeamPageProps) {
  const { id } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  let teamOwnerId: string | null = null
  if (user) {
    const { data: team } = await supabase
      .from("teams")
      .select("id, user_id")
      .eq("id", id)
      .maybeSingle()
    teamOwnerId = (team?.user_id as string | null | undefined) ?? null
  }

  const decision = decideManageAccess({
    teamId: id,
    sessionUserId: user?.id ?? null,
    teamOwnerId,
  })
  if (decision.kind === "redirect") redirect(decision.to)
  if (decision.kind === "not-found") notFound()

  return <TeamManageClient />
}
