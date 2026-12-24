export type PagerSlot = number | "gap"

/**
 * Pages shown by pager A (same rules as the v4 mockup).
 * Compact (mobile) keeps a single 44 px row inside a 288 px inner width:
 * all pages when there are 4 or fewer, otherwise at most the current page plus the ends.
 * Desktop shows the current page and its neighbours.
 */
export function pagerASlots(page: number, pages: number, compact: boolean): PagerSlot[] {
  if (compact) {
    if (pages <= 4) {
      const all: PagerSlot[] = []
      for (let i = 1; i <= pages; i++) all.push(i)
      return all
    }
    if (page <= 2) return [1, 2, "gap", pages]
    if (page >= pages - 1) return [1, "gap", pages - 1, pages]
    return [1, "gap", page, "gap", pages]
  }

  const all: PagerSlot[] = []
  const slots = 5
  if (pages <= slots + 2) {
    for (let i = 1; i <= pages; i++) all.push(i)
    return all
  }
  const edge = 4
  if (page <= edge) {
    for (let i = 1; i <= edge; i++) all.push(i)
    return [...all, "gap", pages]
  }
  if (page >= pages - edge + 1) {
    for (let i = pages - edge + 1; i <= pages; i++) all.push(i)
    return [1, "gap", ...all]
  }
  return [1, "gap", page - 1, page, page + 1, "gap", pages]
}
