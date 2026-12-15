"use client"

import { JamsPaged } from "@/components/explore/jams-list"

/** Explore › Jams. */
export function JamsPanel() {
  return (
    <div
      role="tabpanel"
      id="explore-panel-jams"
      aria-labelledby="explore-tab-jams"
      className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 lg:px-6"
    >
      <JamsPaged heading="Jams on the calendar" />
    </div>
  )
}
