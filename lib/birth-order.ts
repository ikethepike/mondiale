import { COUNTRIES } from '~~/data/countries.gen'
import { shuffleArray } from '~~/lib/arrays'
import type { BirthOrderChallenge } from '~~/types/challenges/final-challenge.type'
import type { GameDifficulty } from '~~/types/game.types'
import type { ISOCountryCode } from '~~/types/geography.types'

export const BIRTH_ORDER_TUNING: {
  [difficulty in GameDifficulty]: {
    deckSize: number
    /** Years between the deal's two closest countries: never nearer than the
     *  first, and no wider than the second wherever the board can manage it. */
    closestPair: [minimum: number, maximum: number]
    /** Population a country needs to be dealt: how well known it has to be. */
    minimumPopulation: number
    slips: number
  }
} = {
  easy: { deckSize: 4, closestPair: [20, Infinity], minimumPopulation: 5_000_000, slips: 1 },
  normal: { deckSize: 5, closestPair: [8, 16], minimumPopulation: 1_000_000, slips: 1 },
  hard: { deckSize: 5, closestPair: [4, 10], minimumPopulation: 0, slips: 0 },
}

const FIRST_MODERN_BIRTH = 1776
/** The Factbook dates these to a revolution, a constitution, a new regime in an
 *  old state or a disputed declaration, so placing them by independence would
 *  punish a right answer. */
const DISPUTED_BIRTHS = new Set<ISOCountryCode>([
  'BG',
  'BT',
  'CN',
  'DK',
  'FR',
  'HU',
  'IR',
  'JP',
  'MN',
  'RU',
  'TL',
])

/** A second defensible year, where declaration, recognition or unification fell
 *  apart: a deal keeps its distance from both. */
const SECOND_BIRTHS: Partial<Record<ISOCountryCode, number>> = {
  CL: 1818,
  CO: 1819,
  CU: 1898,
  DE: 1990,
  EC: 1830,
  EE: 1991,
  GR: 1821,
  ID: 1949,
  IS: 1944,
  KP: 1948,
  KR: 1948,
  LA: 1953,
  LT: 1990,
  LV: 1991,
  ME: 1878,
  MX: 1821,
  PA: 1821,
  PH: 1898,
  RS: 1878,
  TZ: 1961,
  VE: 1821,
  VN: 1954,
  YE: 1918,
  ZA: 1961,
}

const DEAL_ATTEMPTS = 200

export const birthYear = (isoCode: ISOCountryCode): number | undefined =>
  COUNTRIES[isoCode]?.government.independence?.amount

export const canDealBirth = (isoCode: ISOCountryCode): boolean =>
  (birthYear(isoCode) ?? 0) >= FIRST_MODERN_BIRTH && !DISPUTED_BIRTHS.has(isoCode)

/** Years between two countries, taken from the nearest of their defensible dates. */
export const birthGap = (a: ISOCountryCode, b: ISOCountryCode): number => {
  const [first, second] = [a, b]
    .map(isoCode => {
      const year = birthYear(isoCode) ?? 0
      const other = SECOND_BIRTHS[isoCode] ?? year
      return [Math.min(year, other), Math.max(year, other)] as const
    })
    .sort((left, right) => left[0] - right[0])
  return Math.max(0, second[0] - first[1])
}

const drawApart = (
  pool: readonly ISOCountryCode[],
  deckSize: number,
  minimumGap: number
): ISOCountryCode[] | undefined => {
  const countries: ISOCountryCode[] = []
  for (const isoCode of shuffleArray([...pool])) {
    if (countries.every(dealt => birthGap(dealt, isoCode) >= minimumGap)) countries.push(isoCode)
    if (countries.length === deckSize) return countries
  }
  return undefined
}

export const closestBirths = (countries: readonly ISOCountryCode[]): number =>
  Math.min(
    ...countries.flatMap((isoCode, index) =>
      countries.slice(index + 1).map(other => birthGap(isoCode, other))
    )
  )

export const pickBirthOrder = (
  pool: readonly ISOCountryCode[],
  difficulty: GameDifficulty
): BirthOrderChallenge | undefined => {
  const { deckSize, closestPair, minimumPopulation, slips } = BIRTH_ORDER_TUNING[difficulty]
  const [minimumGap, maximumGap] = closestPair
  const dated = pool.filter(
    isoCode =>
      canDealBirth(isoCode) &&
      (COUNTRIES[isoCode].people.population?.amount ?? 0) >= minimumPopulation
  )
  let deal: ISOCountryCode[] | undefined
  for (let attempt = 0; attempt < DEAL_ATTEMPTS; attempt++) {
    const countries = drawApart(dated, deckSize, minimumGap)
    if (!countries) continue
    deal = countries
    if (closestBirths(countries) <= maximumGap) break
  }
  return deal && { _type: 'birth-order-challenge', countries: deal, slips }
}

/** The dealt countries, oldest first. */
export const birthOrder = ({
  countries,
}: Pick<BirthOrderChallenge, 'countries'>): ISOCountryCode[] =>
  [...countries].sort((a, b) => (birthYear(a) ?? 0) - (birthYear(b) ?? 0))

/**
 * Replays the taps: each one either places the oldest country still waiting or
 * is a slip that leaves the line as it stands. The last country places itself.
 */
export const replayBirthOrder = (
  challenge: BirthOrderChallenge,
  picks: readonly ISOCountryCode[]
): { placed: ISOCountryCode[]; slips: ISOCountryCode[]; won: boolean; lost: boolean } => {
  const order = birthOrder(challenge)
  const slips: ISOCountryCode[] = []
  let next = 0
  for (const isoCode of picks) {
    if (isoCode === order[next]) next++
    else slips.push(isoCode)
  }
  const lost = slips.length > challenge.slips
  const won = !lost && next >= order.length - 1
  return { placed: won ? order : order.slice(0, next), slips, won, lost }
}

/** A placed country, a stranger to the deal, or the slip just made: no answer at all. */
export const countsAsBirthPick = (
  challenge: BirthOrderChallenge,
  picks: readonly ISOCountryCode[],
  isoCode: ISOCountryCode
): boolean =>
  challenge.countries.includes(isoCode) &&
  !replayBirthOrder(challenge, picks).placed.includes(isoCode) &&
  picks.at(-1) !== isoCode
