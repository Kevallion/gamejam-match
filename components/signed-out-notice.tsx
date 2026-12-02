import { Lock } from "lucide-react"
import { SignInButton } from "@/components/sign-in-button"

/**
 * Shown instead of jammer data to signed-out visitors: profiles and the
 * Directory are only readable with a session (S7). `next` is where sign-in
 * returns to.
 */
export function SignedOutNotice({
  title = "Sign in to see jammers",
  description = "Jammer profiles are only visible to signed-in members.",
  next,
}: {
  title?: string
  description?: string
  next?: string
}) {
  return (
    <section className="px-4 py-12 sm:px-6">
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-2xl border border-border/50 bg-card/70 p-8 text-center shadow-[3px_3px_0_0_var(--neo-shadow)]">
        <Lock className="size-8 text-muted-foreground" aria-hidden />
        <h2 className="text-lg font-semibold text-foreground">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
        <SignInButton next={next} />
      </div>
    </section>
  )
}
