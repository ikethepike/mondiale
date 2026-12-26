import { clamp } from './number'

/** The sail chip's disc at scale 1, in screen pixels. */
export const SEA_CHIP_RADIUS_PX = 10
/** Most of its crossing a chip may cover while it still rides the line. */
const SEA_CHIP_ARC_SHARE = 0.5
/** Smallest scale the ship glyph still reads at. */
const SEA_CHIP_MIN_SCALE = 0.7
const SEA_CHIP_GAP_PX = 4

/**
 * Size a sail chip to its crossing as drawn: it shrinks to a share of the
 * line, and once that would be illegible it moors `asidePx` off it instead of
 * burying a strait a few pixels wide.
 */
export const seaChipFit = (arcPx: number, maxScale: number): { scale: number; asidePx: number } => {
  const fitted = (arcPx * SEA_CHIP_ARC_SHARE) / (SEA_CHIP_RADIUS_PX * 2)
  const scale = clamp(fitted, SEA_CHIP_MIN_SCALE, maxScale)
  return {
    scale,
    asidePx: fitted < SEA_CHIP_MIN_SCALE ? SEA_CHIP_RADIUS_PX * scale + SEA_CHIP_GAP_PX : 0,
  }
}
