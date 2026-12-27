import { MIN_TREND_SPAN_YEARS, type TrendSeries } from '~~/lib/trends'
import { clamp01 } from '~~/lib/number'
import { clampScore } from '~~/lib/scoring'
import type { TrendRaceChallenge } from '~~/types/challenges/group-modes.type'
import type { ISOCountryCode } from '~~/types/geography.types'

export const TREND_RACE_TUNING = {
  /** The field stands on the line this long: a backing here pays the full pot. */
  paradeSeconds: 6,
  runSeconds: 26,
  /** What backing the winner still pays on the finish line. */
  lateFloor: 0.1,
  /** Above 1 the pay holds early and falls late. At 1, following whoever leads
   *  a tenth of the way in beats every later decision and nobody ever switches. */
  holdCurve: 1.5,
  runnerUpShare: 0.3,
  minimumSpanYears: MIN_TREND_SPAN_YEARS,
  /** Backings a seat's record keeps, newest last. */
  recordLimit: 12,
} as const

export const TREND_RACE_SECONDS = TREND_RACE_TUNING.paradeSeconds + TREND_RACE_TUNING.runSeconds

/** A country backed, and how far through the race (0..1) the seat committed. */
export interface TrendBacking {
  isoCode: ISOCountryCode
  at: number
}

type TrendRaceWindow = Pick<TrendRaceChallenge, 'windowStartYear' | 'windowEndYear'>

/** How far the race has run, 0 on the start line and 1 at the finish. */
export const trendRacePosition = (elapsedMs: number): number =>
  clamp01((elapsedMs / 1000 - TREND_RACE_TUNING.paradeSeconds) / TREND_RACE_TUNING.runSeconds)

export const trendRaceYear = (window: TrendRaceWindow, position: number): number =>
  window.windowStartYear + (window.windowEndYear - window.windowStartYear) * clamp01(position)

/** A series read at any year, straight between its points and flat past its ends. */
export const trendAmountAt = (series: TrendSeries, year: number): number => {
  const next = series.findIndex(([pointYear]) => pointYear >= year)
  if (next === -1) return series[series.length - 1][1]
  if (next === 0) return series[0][1]
  const [fromYear, from] = series[next - 1]
  const [toYear, to] = series[next]
  return from + ((to - from) * (year - fromYear)) / (toYear - fromYear)
}

/** Change since the start line at `year` — what the race is run on. */
export const trendRaceChange = (
  series: TrendSeries,
  window: TrendRaceWindow,
  year: number
): number => trendAmountAt(series, year) - trendAmountAt(series, window.windowStartYear)

/** The line a runner has drawn by `year`, as change since the start. */
export const trendRaceTrail = (
  series: TrendSeries,
  window: TrendRaceWindow,
  year: number
): TrendSeries => {
  const inner = series
    .map(([pointYear]) => pointYear)
    .filter(pointYear => pointYear > window.windowStartYear && pointYear < year)
  return [window.windowStartYear, ...inner, year].map(pointYear => [
    pointYear,
    trendRaceChange(series, window, pointYear),
  ])
}

/** The field by ground covered in the raced direction, furthest first. */
export const trendRaceOrder = <T extends { change: number }>(
  field: readonly T[],
  direction: TrendRaceChallenge['direction']
): T[] => {
  const sign = direction === 'risen' ? 1 : -1
  return [...field].sort((a, b) => sign * (b.change - a.change))
}

/** The share of the pot a backing made at `at` is still worth. */
export const trendBackingWorth = (at: number): number =>
  1 - (1 - TREND_RACE_TUNING.lateFloor) * clamp01(at) ** TREND_RACE_TUNING.holdCurve

/** A backing as the seat's record (`SeatCursor.spent`) keeps it. */
export const recordTrendBacking = (
  spent: readonly string[],
  { isoCode, at }: TrendBacking
): string[] =>
  [...spent, `${isoCode}@${clamp01(at).toFixed(4)}`].slice(-TREND_RACE_TUNING.recordLimit)

export const readTrendBackings = (spent: readonly string[] | undefined): TrendBacking[] =>
  (spent ?? []).flatMap(entry => {
    const [isoCode, at] = entry.split('@')
    const position = Number(at)
    return isoCode && at && Number.isFinite(position)
      ? [{ isoCode: isoCode as ISOCountryCode, at: clamp01(position) }]
      : []
  })

/** What one backing pays if the race ends as it is dealt. */
export const trendBackingPay = (
  challenge: Pick<TrendRaceChallenge, 'standings' | 'maximumPoints'>,
  backing: TrendBacking | undefined
): number => {
  const place = backing ? challenge.standings.indexOf(backing.isoCode) : -1
  const share = place === 0 ? 1 : place === 1 ? TREND_RACE_TUNING.runnerUpShare : 0
  return backing
    ? clampScore(
        challenge.maximumPoints * share * trendBackingWorth(backing.at),
        challenge.maximumPoints
      )
    : 0
}
