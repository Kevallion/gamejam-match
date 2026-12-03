const numberFormat = new Intl.NumberFormat("en-US")

/** Locale-aware integer display (thousands separators): 1,250 instead of 1250. */
export function formatNumber(value: number): string {
  return numberFormat.format(value)
}
