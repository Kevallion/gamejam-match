import type { Metadata } from "next"
import { NotFoundV4 } from "@/components/v4/not-found-v4"
import { PublicOrAppNavbar } from "@/components/landing/public-header-v4"

export const metadata: Metadata = {
  title: "Page not found",
}

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <PublicOrAppNavbar />
      <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col justify-center">
        <NotFoundV4
          title="This page drifted out to sea"
          body="The page you are looking for does not exist, or it was moved."
        />
      </main>
    </div>
  )
}
