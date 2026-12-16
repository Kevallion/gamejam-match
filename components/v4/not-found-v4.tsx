import Link from "next/link"
import { House, UsersRound, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

const BTN =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 text-base font-bold transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

export type NotFoundAction = { href: string; label: string; icon: LucideIcon; primary?: boolean }

/**
 * INT-6: v4 404 view (mockup 404.html). Big teal code, one sentence, two ways out.
 * Used by app/not-found.tsx and by the squad page when a squad is gone.
 */
export function NotFoundV4({
  title,
  body,
  code = "404",
  actions = [
    { href: "/", label: "Go home", icon: House, primary: true },
    { href: "/teams", label: "Explore squads", icon: UsersRound },
  ],
}: {
  title: string
  body: string
  code?: string
  actions?: NotFoundAction[]
}) {
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 px-4 py-16 text-center min-[901px]:py-24">
      <p aria-hidden className="text-8xl font-black leading-none tracking-tight text-teal tabular-nums">
        {code}
      </p>
      <h1 className="text-balance text-3xl font-extrabold tracking-tight text-foreground">{title}</h1>
      <p className="max-w-[48ch] text-pretty text-base text-muted-foreground">{body}</p>
      <div className="flex flex-wrap justify-center gap-2 pt-2">
        {actions.map(({ href, label, icon: Icon, primary }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              BTN,
              primary ? "border-teal bg-teal font-extrabold text-teal-foreground hover:opacity-90" : "border-border bg-card text-foreground hover:bg-muted",
            )}
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </Link>
        ))}
      </div>
    </section>
  )
}
