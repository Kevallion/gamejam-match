/** Quota of active availability announcements per user (squad listings are not part of it). */
export const AVAILABILITY_QUOTA = 3

/** Fired after an availability post is created, deleted or renewed so the app shell can recount. */
export const AVAILABILITY_POSTS_CHANGED_EVENT = "gjc:availability-posts-changed"

export function notifyAvailabilityPostsChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AVAILABILITY_POSTS_CHANGED_EVENT))
}
