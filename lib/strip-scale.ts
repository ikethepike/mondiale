/** Past this max/min ratio a positive field reads on a log axis. */
const LOG_SPREAD = 50
/** A linear axis is squashed when the middle 80% of the field fits in this share of it. */
const SQUASHED_SPAN = 0.2

const linear = (amount: number) => amount

const median = (sorted: readonly number[]): number => sorted[Math.floor(sorted.length / 2)]!

/**
 * Where an amount falls along its field, 0 at the lowest and 1 at the highest.
 * A positive field spanning orders of magnitude goes logarithmic; any other
 * field its outliers squash takes a symmetric log around its median.
 */
export const stripScale = (amounts: readonly number[]): ((amount: number) => number) => {
  if (!amounts.length) return () => 0
  const sorted = [...amounts].sort((a, b) => a - b)
  const min = sorted[0]!
  const max = sorted.at(-1)!
  const quantile = (share: number) => sorted[Math.floor(share * (sorted.length - 1))]!

  const warp = (() => {
    if (min > 0 && max / min > LOG_SPREAD) return Math.log10
    if (quantile(0.9) - quantile(0.1) >= SQUASHED_SPAN * (max - min)) return linear
    const centre = median(sorted)
    const spread = median(sorted.map(amount => Math.abs(amount - centre)).sort((a, b) => a - b))
    if (!spread) return linear
    return (amount: number) =>
      Math.sign(amount - centre) * Math.log1p(Math.abs(amount - centre) / spread)
  })()

  const low = warp(min)
  const span = warp(max) - low || 1
  return amount => (warp(amount) - low) / span
}
