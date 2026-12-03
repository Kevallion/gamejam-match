/** DS-30: shared view-transition name of a jammer avatar (card or details dialog -> public profile). */
export function jammerAvatarTransitionName(playerId: string): string {
  return `jammer-avatar-${playerId}`
}
