import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Manage squad",
  description:
    "Edit your squad listing, review members, and manage invitations. Squad management for your game jam squad on GameJamCrew.",
  openGraph: {
    title: "Manage squad — GameJamCrew",
    description:
      "Edit your squad listing, review members, and manage invitations on GameJamCrew.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Manage squad — GameJamCrew",
    description:
      "Edit your squad listing, review members, and manage invitations on GameJamCrew.",
  },
}

export default function ManageTeamLayout({ children }: { children: React.ReactNode }) {
  // INT-2: bottom scroll room for the legacy ?section=danger deep link (desktop only, see globals.css).
  return <div className="manage-scroll-room flex min-h-0 flex-1 flex-col">{children}</div>
}
