"use client"

import { Card, CardContent } from "@/components/ui/card"

export function SyncJamsClient() {
  return (
    <Card className="rounded-2xl">
      <CardContent className="pt-6 text-sm text-muted-foreground">
        <p>
          Itch.io jams are refreshed automatically by a scheduled server job. Manual
          syncing from this page is no longer available.
        </p>
      </CardContent>
    </Card>
  )
}
