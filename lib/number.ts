/** The one two-sided clamp — call sites must not hand-roll Math.min/Math.max chains. */
export const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(maximum, Math.max(minimum, value))

/** Clamp to the unit interval — fractions of a clock, a track, a pot. */
export const clamp01 = (value: number): number => clamp(value, 0, 1)

const NUMBER_BREAKPOINTS = {
  MILLION: 1000000,
  BILLION: 1000000000,
  TRILLION: 1000000000000,
} as const

export const formatNumber = (number: number): string => {
  const formatter = new Intl.NumberFormat()

  // Largest magnitude first — the reverse order made every big number "m"
  switch (true) {
    case number > NUMBER_BREAKPOINTS.TRILLION:
      return (number / NUMBER_BREAKPOINTS.TRILLION).toFixed(2) + 't'
    case number > NUMBER_BREAKPOINTS.BILLION:
      return (number / NUMBER_BREAKPOINTS.BILLION).toFixed(2) + 'b'
    case number > NUMBER_BREAKPOINTS.MILLION:
      return (number / NUMBER_BREAKPOINTS.MILLION).toFixed(2) + 'm'
    default:
      return formatter.format(number)
  }
}

const ORDINAL_SUFFIXES: Partial<Record<Intl.LDMLPluralRule, string>> = {
  one: 'st',
  two: 'nd',
  few: 'rd',
}

/** 1 → "1st", 2 → "2nd" — placement copy on scorecards. */
export const formatOrdinal = (position: number): string => {
  const rule = new Intl.PluralRules('en', { type: 'ordinal' }).select(position)
  return `${position}${ORDINAL_SUFFIXES[rule] ?? 'th'}`
}

/** "12.34m people", "61.3 %" — a country stat with its unit, for lessons.
 *  A `year` is a label, not a quantity: it takes no thousands separator and no
 *  trailing unit, so 2001 reads "2001" and never "2,001 year". */
export const formatAmount = (amount: { amount: number; unit: string }): string => {
  const unit = String(amount.unit ?? '').trim()
  if (unit === 'year') return String(Math.round(amount.amount))
  return unit ? `${formatNumber(amount.amount)} ${unit}` : formatNumber(amount.amount)
}

const COMPACT = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const COMPACT_USD = new Intl.NumberFormat('en', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
})

/** "1.4M" / "$1.4B" — the one compact formatter for tight scorecard columns. */
export const formatCompact = (amount: number, options: { currency?: boolean } = {}): string =>
  (options.currency ? COMPACT_USD : COMPACT).format(amount)

const PROSE_SCALES = [
  [1e9, 'billion'],
  [1e6, 'million'],
] as const

/** The decimals a figure is worth at its size: 675, 23.6, 0.44, 0.012. */
export const steadyDecimals = (value: number): number => {
  const size = Math.abs(value)
  if (size === 0 || size >= 100) return 0
  if (size >= 1) return 1
  return size >= 0.1 ? 2 : 3
}

export const steadyRound = (value: number): number => Number(value.toFixed(steadyDecimals(value)))

/** "26,145", "94 million", "1.3 billion" — a figure as a sentence says it. */
export const formatProseNumber = (value: number, fractionDigits = 0): string => {
  for (const [scale, word] of PROSE_SCALES) {
    if (Math.abs(value) < scale) continue
    const scaled = value / scale
    return `${new Intl.NumberFormat('en', { maximumFractionDigits: Math.abs(scaled) < 10 ? 1 : 0 }).format(scaled)} ${word}`
  }
  return new Intl.NumberFormat('en', { maximumFractionDigits: fractionDigits }).format(value)
}

/** "1,234 km" — the one distance formatter for pin drops, probes and standings. */
export const formatKm = (distanceKm: number): string =>
  `${Math.round(distanceKm).toLocaleString()} km`

/** "3,400 km" at a 100 km grain — the deliberately vague distance for clue copy. */
export const formatApproxKm = (distanceKm: number, grainKm = 100): string =>
  formatKm(Math.round(distanceKm / grainKm) * grainKm)
