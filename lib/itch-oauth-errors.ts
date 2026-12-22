/**
 * Shared client-safe helpers for itch.io OAuth URLs and user-facing error copy.
 */

export type ItchOAuthErrorMessage = {
  title: string
  description: string
}

const ERROR_COPY: Record<string, ItchOAuthErrorMessage> = {
  ITCH_NOT_CONFIGURED: {
    title: "itch.io sign-in unavailable",
    description: "itch.io OAuth is not configured on this environment yet.",
  },
  ITCH_ACCESS_DENIED: {
    title: "itch.io authorization cancelled",
    description: "You declined the itch.io permission prompt. Nothing was changed.",
  },
  ITCH_INVALID_STATE: {
    title: "Session expired",
    description: "The itch.io sign-in request expired or was invalid. Please try again.",
  },
  AUTH_REQUIRED: {
    title: "Sign in required",
    description: "Please sign in to your GameJamCrew account before linking itch.io.",
  },
  USE_LINK_MODE: {
    title: "Already signed in",
    description:
      "You are already signed in. Open Settings > Account to link your itch.io account instead of using Sign in with itch.io.",
  },
  ITCH_ALREADY_LINKED: {
    title: "itch.io account already linked",
    description: "This itch.io account is already connected to another GameJamCrew profile.",
  },
  ACCOUNT_ALREADY_HAS_DIFFERENT_ITCH: {
    title: "Different itch.io account connected",
    description: "Unlink your current itch.io account first before connecting a different one.",
  },
  ITCH_TOKEN_EXCHANGE_FAILED: {
    title: "Could not complete itch.io sign-in",
    description: "itch.io did not return a valid token. Please try again in a moment.",
  },
  ITCH_PROFILE_FETCH_FAILED: {
    title: "Could not load itch.io profile",
    description: "We could not read your itch.io profile right now. Please try again.",
  },
  MIGRATION_PENDING: {
    title: "Feature rolling out",
    description: "itch.io account integration is finishing setup on the server. Please try again shortly.",
  },
  ITCH_OAUTH_ERROR: {
    title: "itch.io authorization failed",
    description: "itch.io returned an error during authorization. Please try again.",
  },
  ITCH_INTERNAL_ERROR: {
    title: "itch.io sign-in failed",
    description: "We could not check your itch.io connection on our side. Please try again in a moment.",
  },
  ITCH_ACCOUNT_CREATE_FAILED: {
    title: "Could not create your account",
    description: "We could not create a GameJamCrew account from your itch.io profile. Please try again, or sign in another way and link itch.io from Settings.",
  },
  ITCH_SAVE_FAILED: {
    title: "Could not save itch.io connection",
    description: "Your itch.io account was authorized but we could not save the connection. Please try again.",
  },
  ITCH_SESSION_FAILED: {
    title: "Could not sign you in",
    description: "Your itch.io account is connected but we could not start your session. Please try again.",
  },
  ITCH_USERNAME_TAKEN: {
    title: "This username already has a GameJamCrew account",
    description:
      "An account with your itch.io username already exists. Sign in to that account to link itch.io automatically, or create a new account anyway.",
  },
  LAST_LOGIN_METHOD: {
    title: "Cannot unlink itch.io",
    description:
      "itch.io is currently your only sign-in method. Unlinking it would lock you out of your account.",
  },
  ITCH_NOT_CONNECTED: {
    title: "itch.io not connected",
    description: "Connect your itch.io account first to browse and import your games.",
  },
  ITCH_TOKEN_REVOKED: {
    title: "itch.io connection expired",
    description: "Your itch.io authorization was revoked or expired. Reconnect itch.io to import games.",
  },
  ITCH_UPSTREAM_ERROR: {
    title: "itch.io is temporarily unavailable",
    description: "We could not reach itch.io right now. Try again shortly or add a game by URL.",
  },
  LIMIT_REACHED: {
    title: "12-game limit reached",
    description: "You can showcase up to 12 shipped games on your profile. Remove one to add another.",
  },
  INVALID_SELECTION: {
    title: "Invalid game selection",
    description: "One or more selected games could not be verified on your itch.io account.",
  },
}

const DEFAULT_ERROR: ItchOAuthErrorMessage = {
  title: "itch.io connection error",
  description: "Something went wrong with itch.io. Please try again.",
}

export function getItchOAuthErrorMessage(code: string | null | undefined): ItchOAuthErrorMessage {
  if (!code) return DEFAULT_ERROR
  const normalized = code.trim().toUpperCase()
  return ERROR_COPY[normalized] ?? DEFAULT_ERROR
}

export function sanitizeItchReturnPath(next: string | null | undefined, fallback = "/dashboard"): string {
  const value = typeof next === "string" ? next.trim() : ""
  if (!value || !value.startsWith("/") || value.startsWith("//")) return fallback
  return value
}

export function buildItchOAuthStartUrl(mode: "login" | "link", next?: string): string {
  const safeNext = sanitizeItchReturnPath(next, mode === "link" ? "/dashboard?tab=settings#settings-account" : "/dashboard")
  const params = new URLSearchParams({ mode, next: safeNext })
  return `/api/auth/itch/start?${params.toString()}`
}
