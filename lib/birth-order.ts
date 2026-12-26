import { COUNTRIES } from '~~/data/countries.gen'
import { shuffleArray } from '~~/lib/arrays'
import type { BirthOrderChallenge } from '~~/types/challenges/final-challenge.type'
import type { GameDifficulty } from '~~/types/game.types'
import type { ISOCountryCode } from '~~/types/geography.types'

export const BIRTH_ORDER_DECK_SIZE = 5
export const BIRTH_ORDER_TUNING: {
  [difficulty in GameDifficulty]: {
    /** Years at least between any two dealt countries. */
    minimumGap: number
    slips: number
  }
} = {
  easy: { minimumGap: 12, slips: 1 },
  normal: { minimumGap: 8, slips: 1 },
  hard: { minimumGap: 3, slips: 0 },
}

const FIRST_MODERN_BIRTH = 1776
/** The Factbook dates these to a revolution, a constitution or a disputed
 *  declaration, so placing them by independence would punish a right answer. */
const DISPUTED_BIRTHS = new Set<ISOCountryCode>([
  'BG',
  'BT',
  'CN',
  'DK',
  'FR',
  'IR',
  'JP',
  'MN',
  'TL',
])

const DEAL_ATTEMPTS = 200

export const birthYear = (isoCode: ISOCountryCode): number | undefined =>
  COUNTRIES[isoCode]?.government.independence?.amount

export const canDealBirth = (isoCode: ISOCountryCode): boolean =>
  (birthYear(isoCode) ?? 0) >= FIRST_MODERN_BIRTH && !DISPUTED_BIRTHS.has(isoCode)

export const pickBirthOrder = (
  pool: readonly ISOCountryCode[],
  difficulty: GameDifficulty
): BirthOrderChallenge | undefined => {
  const { minimumGap, slips } = BIRTH_ORDER_TUNING[difficulty]
  const dated = pool.filter(canDealBirth)
  for (let attempt = 0; attempt < DEAL_ATTEMPTS; attempt++) {
    const countries: ISOCountryCode[] = []
    for (const isoCode of shuffleArray([...dated])) {
      const apart = countries.every(
        dealt => Math.abs(birthYear(dealt)! - birthYear(isoCode)!) >= minimumGap
      )
      if (apart) countries.push(isoCode)
      if (countries.length === BIRTH_ORDER_DECK_SIZE) {
        return { _type: 'birth-order-challenge', countries, slips }
      }
    }
  }
  return undefined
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
