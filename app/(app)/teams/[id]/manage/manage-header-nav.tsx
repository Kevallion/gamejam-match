"use client"

import Link from "next/link"
import { ArrowLeft, UsersRound } from "lucide-react"
import { Button } from "@/components/ui/button"

/** Header links on the manage page: back to the dashboard, and into the squad space. */
export function ManageHeaderNav({ teamId }: { teamId: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-center gap-2">
      <Button
        asChild
        variant="ghost"
        className="h-11 min-h-11 gap-2 text-base text-muted-foreground hover:text-foreground"
      >
        <Link href="/dashboard">
          <ArrowLeft className="size-4" />
          Back to dashboard
        </Link>
      </Button>
      <Button
        asChild
        variant="ghost"
        className="h-11 min-h-11 gap-2 text-base text-muted-foreground hover:text-foreground"
      >
        <Link prefetch={false} href={`/teams/${teamId}`}>
          <UsersRound className="size-4" />
          View squad space
        </Link>
      </Button>
    </div>
  )
}