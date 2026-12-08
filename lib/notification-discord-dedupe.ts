export type DiscordUpdatedFeedItem = {
  id: string
  type: string
  team_id?: string | null
  created_at: string
}

/**
 * Keep a single discord_updated notification per squad in a newest-first feed.
 * Used so a burst of identical edits (double submit, retries) does not stack.
 */
export function dedupeDiscordUpdatedFeed<T extends DiscordUpdatedFeedItem>(items: T[]): T[] {
  const newestByTeam = new Map<string, T>()
  const kept: T[] = []
  for (const item of items) {
    if (item.type !== "discord_updated") {
      kept.push(item)
      continue
    }
    const teamId = item.team_id?.trim()
    if (!teamId) {
      kept.push(item)
      continue
    }
    const current = newestByTeam.get(teamId)
    if (!current || item.created_at > current.created_at) {
      newestByTeam.set(teamId, item)
    }
  }
  const merged = [...kept, ...newestByTeam.values()]
  merged.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))
  return merged
}

/** Recipients who already received the same discord_updated row in the recent window. */
export function filterRecipientsAlreadyNotified(
  recipientIds: string[],
  alreadyNotifiedUserIds: Array<string | null | undefined>,
): string[] {
  const already = new Set(
    alreadyNotifiedUserIds.map((id) => id?.trim()).filter((id): id is string => Boolean(id)),
  )
  return recipientIds.filter((id) => !already.has(id))
}

export function shouldNotifyDiscordLinkChange(
  previousLink: string | null | undefined,
  nextLink: string | null | undefined,
): boolean {
  const previous = (previousLink ?? "").trim()
  const next = (nextLink ?? "").trim()
  return Boolean(next) && previous !== next
}
