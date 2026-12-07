/**
 * Reads the session user's Discord or Google photo from auth metadata.
 * Used by the avatar picker (revert option) and the OAuth callback.
 * Never trusts a client-supplied provider URL.
 */

export type ProviderAvatarProvider = "discord" | "google"

export type ProviderAvatar = {
  url: string
  provider: ProviderAvatarProvider
}

export type AuthUserLike = {
  user_metadata?: Record<string, unknown> | null
  identities?: Array<{
    provider?: string
    identity_data?: Record<string, unknown> | null
  }> | null
}

function normalizeHttpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) return null
  return trimmed
}

function providerFromIdentityName(provider: string | undefined): ProviderAvatarProvider | null {
  if (provider === "discord") return "discord"
  if (provider === "google") return "google"
  return null
}

function inferProviderFromMetadata(
  url: string,
  meta: Record<string, unknown>,
): ProviderAvatarProvider {
  const iss = typeof meta.iss === "string" ? meta.iss.toLowerCase() : ""
  if (iss.includes("accounts.google.com") || iss.includes("google.com")) return "google"
  const lower = url.toLowerCase()
  if (lower.includes("googleusercontent.com")) return "google"
  if (lower.includes("discordapp.com") || lower.includes("discord.com")) return "discord"
  if (typeof meta.picture === "string" && normalizeHttpUrl(meta.picture) === url) {
    return "google"
  }
  return "discord"
}

/**
 * Picks the session's provider photo.
 * Prefers `identities[].identity_data` (Discord first, then Google) and
 * falls back to `user_metadata.avatar_url` / `user_metadata.picture`.
 */
export function extractProviderAvatarFromAuthUser(user: AuthUserLike | null | undefined): ProviderAvatar | null {
  if (!user) return null

  const fromIdentities: ProviderAvatar[] = []
  for (const identity of user.identities ?? []) {
    const provider = providerFromIdentityName(identity.provider)
    if (!provider) continue
    const data = identity.identity_data ?? {}
    const url = normalizeHttpUrl(data.avatar_url ?? data.picture)
    if (url) fromIdentities.push({ url, provider })
  }
  const discord = fromIdentities.find((item) => item.provider === "discord")
  if (discord) return discord
  const google = fromIdentities.find((item) => item.provider === "google")
  if (google) return google

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>
  const url = normalizeHttpUrl(meta.avatar_url ?? meta.picture)
  if (!url) return null
  return { url, provider: inferProviderFromMetadata(url, meta) }
}
