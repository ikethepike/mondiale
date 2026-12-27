import { describe, expect, it } from 'vitest'
import {
  readTrendBackings,
  recordTrendBacking,
  TREND_RACE_SECONDS,
  TREND_RACE_TUNING,
  trendAmountAt,
  trendBackingPay,
  trendBackingWorth,
  trendRaceChange,
  trendRaceOrder,
  trendRacePosition,
  trendRaceSpan,
  trendRaceTrail,
} from '~~/lib/trend-race'
import type { TrendSeries } from '~~/lib/trends'
import type { ISOCountryCode } from '~~/types/geography.types'

const SERIES: TrendSeries = [
  [1980, 10],
  [1990, 20],
  [2000, 0],
]
const WINDOW = { windowStartYear: 1985, windowEndYear: 2000 }
const POT = {
  standings: ['BD', 'KR', 'TR', 'PT'] as ISOCountryCode[],
  maximumPoints: 20,
}

describe('the race clock', () => {
  it('holds the start line through the parade and finishes with the round', () => {
    expect(trendRacePosition(0)).toBe(0)
    expect(trendRacePosition(TREND_RACE_TUNING.paradeSeconds * 1000)).toBe(0)
    expect(trendRacePosition(TREND_RACE_SECONDS * 1000)).toBe(1)
    expect(trendRacePosition(TREND_RACE_SECONDS * 2000)).toBe(1)
  })
})

describe('the drawn line', () => {
  it('reads between points and stays flat past the ends', () => {
    expect(trendAmountAt(SERIES, 1970)).toBe(10)
    expect(trendAmountAt(SERIES, 1985)).toBe(15)
    expect(trendAmountAt(SERIES, 1995)).toBe(10)
    expect(trendAmountAt(SERIES, 2010)).toBe(0)
  })

  it('starts every trail at zero and never draws past the year asked for', () => {
    expect(trendRaceTrail(SERIES, WINDOW, 1985)[0]).toEqual([1985, 0])
    const trail = trendRaceTrail(SERIES, WINDOW, 1995)
    expect(trail).toEqual([
      [1985, 0],
      [1990, 5],
      [1995, -5],
    ])
    expect(trail.at(-1)![1]).toBe(trendRaceChange(SERIES, WINDOW, 1995))
  })

  it('cuts a series to the raced window with the ends the race was run on', () => {
    const span = trendRaceSpan(SERIES, WINDOW)
    expect(span).toEqual([
      [1985, 15],
      [1990, 20],
      [2000, 0],
    ])
    expect(span.at(-1)![1] - span[0]![1]).toBe(trendRaceChange(SERIES, WINDOW, 2000))
  })

  it('orders a falling race by the deepest fall', () => {
    const field = [{ change: -2 }, { change: -9 }, { change: -5 }]
    expect(trendRaceOrder(field, 'fallen').map(({ change }) => change)).toEqual([-9, -5, -2])
    expect(trendRaceOrder(field, 'risen').map(({ change }) => change)).toEqual([-2, -5, -9])
  })
})

describe('backings', () => {
  it('pays the full pot on the start line and only ever less after it', () => {
    expect(trendBackingPay(POT, { isoCode: 'BD', at: 0 })).toBe(20)
    const worth = Array.from({ length: 21 }, (_, step) => trendBackingWorth(step / 20))
    expect(worth).toEqual([...worth].sort((a, b) => b - a))
    expect(worth.at(-1)).toBeCloseTo(TREND_RACE_TUNING.lateFloor)
  })

  it('cuts the runner-up in, and nobody behind it', () => {
    expect(trendBackingPay(POT, { isoCode: 'KR', at: 0 })).toBe(6)
    expect(trendBackingPay(POT, { isoCode: 'TR', at: 0 })).toBe(0)
    expect(trendBackingPay(POT, { isoCode: 'SE', at: 0 })).toBe(0)
    expect(trendBackingPay(POT, undefined)).toBe(0)
    expect(trendBackingPay({ ...POT, maximumPoints: 22 }, { isoCode: 'KR', at: 0 })).toBe(7)
  })

  it('survives the record, keeps the newest, and drops what it cannot read', () => {
    const spent = recordTrendBacking(recordTrendBacking([], { isoCode: 'KR', at: 0 }), {
      isoCode: 'BD',
      at: 0.5,
    })
    expect(readTrendBackings(spent)).toEqual([
      { isoCode: 'KR', at: 0 },
      { isoCode: 'BD', at: 0.5 },
    ])
    expect(readTrendBackings(['FR', 'KR@x'])).toEqual([])

    let long: string[] = []
    for (let tap = 0; tap < 40; tap++) {
      long = recordTrendBacking(long, { isoCode: tap % 2 ? 'KR' : 'BD', at: tap / 40 })
    }
    expect(long).toHaveLength(TREND_RACE_TUNING.recordLimit)
    expect(readTrendBackings(long).at(-1)).toEqual({ isoCode: 'KR', at: 0.975 })
  })
})
