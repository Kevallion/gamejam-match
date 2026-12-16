import type { Metadata } from "next"
import { NotFoundV4 } from "@/components/v4/not-found-v4"
import { Navbar } from "@/components/navbar"

export const metadata: Metadata = {
  title: "Page not found",
}

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <Navbar />
      <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col justify-center">
        <NotFoundV4
          title="This page drifted out to sea"
          body="The page you are looking for does not exist, or it was moved."
        />
      </main>
    </div>
  )
}
