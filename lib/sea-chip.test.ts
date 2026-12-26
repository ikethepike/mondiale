import { describe, expect, it } from 'vitest'
import { SEA_CHIP_RADIUS_PX, seaChipFit } from './sea-chip'

describe('seaChipFit', () => {
  it('never covers more than half of the line it rides', () => {
    for (const arcPx of [28, 40, 60, 200]) {
      const { scale, asidePx } = seaChipFit(arcPx, 2)
      expect(asidePx).toBe(0)
      expect(scale * SEA_CHIP_RADIUS_PX * 2).toBeLessThanOrEqual(arcPx / 2)
    }
  })

  it('moors clear of a strait too short to carry it', () => {
    for (const arcPx of [0, 1, 12, 27]) {
      const { scale, asidePx } = seaChipFit(arcPx, 2)
      expect(asidePx).toBeGreaterThan(scale * SEA_CHIP_RADIUS_PX)
    }
  })

  it('stops growing at the cap', () => {
    expect(seaChipFit(5000, 2).scale).toBe(2)
  })
})
