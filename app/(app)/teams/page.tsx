import type { Metadata } from "next"
import { Suspense } from "react"
import { redirect } from "next/navigation"
import { Navbar } from "@/components/navbar"
import { HomeShell } from "@/components/home-shell"
import { resolveTeamsJamRedirect } from "@/lib/upcoming-jams-api"

export const metadata: Metadata = {
  title: "Find a Squad",
  description: "Browse open game jam squads looking for developers, artists, audio designers and more. Find your perfect jam squad.",
  openGraph: {
    title: "Find a Squad — GameJamCrew",
    description:
      "Browse open game jam squads looking for developers, artists, audio designers and more. Find your perfect jam squad.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Find a Squad — GameJamCrew",
    description:
      "Browse open game jam squads looking for developers, artists, audio designers and more. Find your perfect jam squad.",
  },
}

export default async function TeamsBrowsePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const redirectTarget = resolveTeamsJamRedirect(params)
  if (redirectTarget) {
    redirect(redirectTarget)
  }

  return (
    <>
      <Navbar />
      <Suspense fallback={<div className="min-h-dvh" />}>
        <HomeShell />
      </Suspense>
    </>
  )
}
