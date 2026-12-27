import { describe, expect, it } from 'vitest'
import { COUNTRIES } from '~~/data/countries.gen'
import { stripScale } from '~~/lib/strip-scale'
import { TREND_METRICS, type TrendMetricId } from '~~/lib/trends'
import { TRENDS } from '~~/lib/trends-data'
import { getValueByAccessorID } from '~~/lib/values'
import { GROUP_CHALLENGE_ACCESSOR_IDS } from '~~/types/challenges/group-challenge.type'

describe('stripScale', () => {
  const expectSpread = (id: string, field: (number | undefined)[]) => {
    const amounts = field
      .filter((amount): amount is number => Number.isFinite(amount))
      .sort((a, b) => a - b)
    if (!amounts.length) return
    const places = amounts.map(stripScale(amounts))
    expect(places[0], id).toBeCloseTo(0)
    expect(places.at(-1), id).toBeCloseTo(1)
    expect(places, id).toEqual([...places].sort((a, b) => a - b))
    const middle =
      places[Math.floor(places.length * 0.9)]! - places[Math.floor(places.length * 0.1)]!
    expect(middle, id).toBeGreaterThan(0.2)
  }

  it('spreads the middle of every stat across the strip', () => {
    for (const id of GROUP_CHALLENGE_ACCESSOR_IDS) {
      expectSpread(
        id,
        Object.keys(COUNTRIES).map(isoCode => getValueByAccessorID(isoCode, id)?.amount)
      )
    }
  })

  it('spreads the middle of every trend across the strip', () => {
    for (const metric of Object.keys(TREND_METRICS) as TrendMetricId[]) {
      expectSpread(
        metric,
        Object.values(TRENDS).map(trend => trend?.[metric]?.at(-1)?.[1])
      )
    }
  })

  it('keeps an even field linear', () => {
    expect(stripScale([0, 25, 50, 75, 100])(50)).toBe(0.5)
  })
})
