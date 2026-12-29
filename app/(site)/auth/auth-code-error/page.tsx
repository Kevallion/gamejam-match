import type { Metadata } from "next"
import Link from "next/link"
import { TriangleAlert } from "lucide-react"
import { SignInButton } from "@/components/sign-in-button"
import { AuthCodeErrorClient } from "./auth-code-error-client"

export const metadata: Metadata = {
  title: "Sign-in error",
  description:
    "Something went wrong while signing in. Troubleshooting tips for GameJamCrew authentication.",
  robots: { index: false, follow: false },
  openGraph: {
    title: "Sign-in error - GameJamCrew",
    description: "Something went wrong while signing in. See how to fix common authentication issues.",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Sign-in error - GameJamCrew",
    description: "Something went wrong while signing in. See how to fix common authentication issues.",
  },
}

const REASON_MESSAGES: Record<string, string> = {
  no_code:
    "The sign-in provider did not return an authorization code. Please try signing in again.",
  auth_failed:
    "The session could not be created (cookies blocked or server error). Try opening the link in an external browser instead of an in-app browser.",
  missing_env:
    "Missing environment variables (NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY). Check your .env.local file.",
  "PKCE flow failed":
    "Incorrect redirect URL. Add your /auth/callback URL in Supabase Authentication URL Configuration.",
  "Invalid grant": "Code expired or already used. Try signing in again.",
}

const EXPIRED_OR_USED_LINK_HINT =
  "Sign-in links work once and expire. Request a new one to try again."

const GENERIC_SIGN_IN_HINT =
  "We couldn't complete your sign-in. Please try again or use another sign-in method."

function isExpiredOrUsedLinkError(
  decodedReason: string | null,
  errorCode: string | null,
  errorDescription: string | null,
): boolean {
  const combined = [decodedReason, errorCode, errorDescription]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" ")
    .toLowerCase()

  if (!combined) return false
  if (combined.includes("otp_expired")) return true
  if (combined.includes("invalid grant")) return true
  if (combined.includes("link is invalid or has expired")) return true
  if (combined.includes("token has expired")) return true
  if (combined.includes("already used")) return true
  if (combined.includes("expired") && /(link|otp|token|code|magic)/.test(combined)) return true
  return false
}

export default async function AuthCodeErrorPage({
  searchParams,
}: {
  searchParams: Promise<{
    reason?: string
    error?: string
    error_code?: string
    error_description?: string
  }>
}) {
  const params = await searchParams
  const reason = params?.reason ?? params?.error ?? null
  let decoded: string | null = null
  if (reason) {
    try {
      decoded = decodeURIComponent(reason)
    } catch {
      decoded = reason
    }
  }
  const errorCode = params?.error_code ?? null
  const errorDescription = params?.error_description ?? null

  const helpMessage =
    decoded && REASON_MESSAGES[decoded]
      ? REASON_MESSAGES[decoded]
      : decoded
        ? `Supabase error: ${decoded}`
        : "An error occurred while signing you in. Please try again."

  const guidanceMessage = isExpiredOrUsedLinkError(decoded, errorCode, errorDescription)
    ? EXPIRED_OR_USED_LINK_HINT
    : GENERIC_SIGN_IN_HINT

  return (
    <AuthCodeErrorClient hasErrorInUrl={!!reason}>
      {/* INT-6 / UI-ANTI-AI-P4: canvas-first error state with left accent rule, zero boxed card wrapper. */}
      <main id="main-content" tabIndex={-1} className="flex flex-1 items-center justify-center bg-background px-4 py-14">
        <section
          role="alert"
          className="flex w-full max-w-lg min-w-0 flex-col items-start gap-4 border-l-4 border-destructive pl-5"
        >
          <div className="flex items-center gap-2.5 text-destructive">
            <TriangleAlert className="size-5 shrink-0" aria-hidden />
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground">Sign-in did not work</h1>
          </div>
          <p className="text-base leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{helpMessage}</p>
          <p className="text-base leading-relaxed text-muted-foreground">{guidanceMessage}</p>
          <div className="mt-2 flex flex-wrap gap-3">
            <SignInButton className="min-h-11 px-5 text-base font-extrabold" />
            <Link
              href="/"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border/70 bg-background px-4 text-base font-bold text-foreground transition-colors hover:border-teal hover:bg-muted/40 dark:border-white/[0.12] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              Back to home
            </Link>
          </div>
        </section>
      </main>
    </AuthCodeErrorClient>
  )
}
