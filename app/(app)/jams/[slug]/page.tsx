import { cache } from "react"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Navbar } from "@/components/navbar"
import { MainRegion } from "@/components/main-region"
import { JamDetailClient } from "@/components/jams/jam-detail-client"
import { getJamDetail } from "@/lib/jams/get-jam-detail"

export const dynamic = "force-dynamic"

const getCachedJamDetail = cache(async (slug: string) => getJamDetail(slug))

type JamDetailPageProps = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: JamDetailPageProps): Promise<Metadata> {
  const { slug } = await params
  const data = await getCachedJamDetail(slug)
  if (!data) {
    return { title: "Jam not found" }
  }

  const { jam } = data
  const description =
    jam.recruiting_squads_count > 0
      ? `${jam.recruiting_squads_count} recruiting ${jam.recruiting_squads_count === 1 ? "squad" : "squads"} for ${jam.title} on GameJamCrew.`
      : `Browse squads and available jammers for ${jam.title} on GameJamCrew.`

  return {
    title: jam.title,
    description,
    openGraph: {
      title: `${jam.title} — GameJamCrew`,
      description,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${jam.title} — GameJamCrew`,
      description,
    },
  }
}

export default async function JamDetailPage({ params }: JamDetailPageProps) {
  const { slug } = await params
  const data = await getCachedJamDetail(slug)
  if (!data) {
    notFound()
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar />
      <MainRegion className="flex-1">
        <JamDetailClient data={data} />
      </MainRegion>
    </div>
  )
}
