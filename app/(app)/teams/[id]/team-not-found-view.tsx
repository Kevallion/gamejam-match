import { ArrowLeft, Plus } from "lucide-react"
import { Navbar } from "@/components/navbar"
import { MainRegion } from "@/components/main-region"
import { NotFoundV4 } from "@/components/v4/not-found-v4"

/** Shown for a deleted, expired or unknown squad: by the client page and by not-found.tsx (real 404). INT-6: v4 404 view. */
export function TeamNotFoundView() {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <Navbar />
      <MainRegion className="flex flex-1 flex-col justify-center">
        <NotFoundV4
          title="This squad is no longer available"
          body="The squad may have been removed, or the listing has expired."
          actions={[
            { href: "/teams", label: "All squads", icon: ArrowLeft, primary: true },
            { href: "/create-team", label: "Form a squad", icon: Plus },
          ]}
        />
      </MainRegion>
    </div>
  )
}
