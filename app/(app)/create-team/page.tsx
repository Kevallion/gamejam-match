import { Suspense } from "react"
import Link from "next/link"
import { Navbar } from "@/components/navbar"
import { CreateTeamForm } from "@/components/create-team-form"
import type { Metadata } from "next"
import { MainRegion } from "@/components/main-region"

export const metadata: Metadata = {
  title: "Form a Squad",
  description: "Create a new squad listing for your game jam. Describe your project, pick the roles you need, and find the perfect teammates.",
  openGraph: {
    title: "Form a Squad — GameJamCrew",
    description:
      "Create a new squad listing for your game jam. Describe your project, pick the roles you need, and find the perfect teammates.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Form a Squad — GameJamCrew",
    description:
      "Create a new squad listing for your game jam. Describe your project, pick the roles you need, and find the perfect teammates.",
  },
}

export default function CreateTeamPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar />
      <MainRegion className="flex-1 px-4 pb-16 pt-6 lg:px-6 min-[901px]:pt-10">
        {/* INT-6: v4 page head (mockup create-squad.html), then the 4-step wizard with a live preview from 1024 px. */}
        <div className="mx-auto w-full max-w-6xl">
          <nav aria-label="Breadcrumb" className="mb-2 flex flex-wrap items-center gap-2 text-base text-muted-foreground">
            <Link href="/teams" className="inline-flex min-h-11 items-center font-bold hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal">
              Squads
            </Link>
            <span aria-hidden>/</span>
            <span aria-current="page">Form a squad</span>
          </nav>
          <div className="mb-6 min-w-0">
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground min-[901px]:text-4xl">Form a squad</h1>
            <p className="mt-1 text-base text-muted-foreground">Four short steps. You can edit everything later.</p>
          </div>
          <Suspense>
            <CreateTeamForm />
          </Suspense>
        </div>
      </MainRegion>
    </div>
  )
}
