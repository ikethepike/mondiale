import { describe, expect, it } from 'vitest'
import { COUNTRIES } from '~~/data/countries.gen'
import {
  BIRTH_ORDER_TUNING,
  birthGap,
  birthOrder,
  canDealBirth,
  closestBirths,
  countsAsBirthPick,
  pickBirthOrder,
  replayBirthOrder,
} from '~~/lib/birth-order'
import { playableCountries } from '~~/lib/game-rules'
import type { BirthOrderChallenge } from '~~/types/challenges/final-challenge.type'
import type { Game } from '~~/types/game.types'
import type { ISOCountryCode } from '~~/types/geography.types'

const DEALS = 400
const DECK: BirthOrderChallenge = {
  _type: 'birth-order-challenge',
  countries: ['UA', 'IN', 'BR', 'NG', 'NO'],
  slips: 1,
}
const ORDER: ISOCountryCode[] = ['BR', 'NO', 'IN', 'NG', 'UA']

const worldPool = (difficulty: Game['difficulty']) =>
  playableCountries({ regions: [], difficulty } as unknown as Game)

describe('replayBirthOrder', () => {
  it('orders the deal by independence', () => {
    expect(birthOrder(DECK)).toEqual(ORDER)
  })

  it('wins once only the youngest is left, which places itself', () => {
    expect(replayBirthOrder(DECK, ORDER.slice(0, 3)).won).toBe(false)
    expect(replayBirthOrder(DECK, ORDER.slice(0, 4))).toMatchObject({ won: true, placed: ORDER })
  })

  it('keeps the line through a forgiven slip and ends on the next', () => {
    const once = replayBirthOrder(DECK, ['BR', 'UA'])
    expect(once).toMatchObject({ placed: ['BR'], slips: ['UA'], won: false, lost: false })
    expect(replayBirthOrder(DECK, ['BR', 'UA', 'NO', 'IN', 'NG']).won).toBe(true)
    expect(replayBirthOrder(DECK, ['BR', 'UA', 'IN']).lost).toBe(true)
  })

  it('ends a hard run on its first slip', () => {
    expect(replayBirthOrder({ ...DECK, slips: 0 }, ['UA']).lost).toBe(true)
  })

  it('charges nothing for a stranger, a placed country or the same slip twice', () => {
    expect(countsAsBirthPick(DECK, [], 'FR')).toBe(false)
    expect(countsAsBirthPick(DECK, ['BR'], 'BR')).toBe(false)
    expect(countsAsBirthPick(DECK, ['UA'], 'UA')).toBe(false)
    expect(countsAsBirthPick(DECK, ['UA', 'BR'], 'UA')).toBe(true)
  })
})

describe('pickBirthOrder', () => {
  it.each(['easy', 'normal', 'hard'] as const)('deals %s to its own tuning', difficulty => {
    const { deckSize, closestPair, minimumPopulation, slips } = BIRTH_ORDER_TUNING[difficulty]
    for (let deal = 0; deal < DEALS; deal++) {
      const challenge = pickBirthOrder(worldPool(difficulty), difficulty)!
      expect(challenge.countries).toHaveLength(deckSize)
      expect(challenge.slips).toBe(slips)
      for (const isoCode of challenge.countries) {
        expect(canDealBirth(isoCode)).toBe(true)
        expect(COUNTRIES[isoCode].people.population!.amount).toBeGreaterThanOrEqual(
          minimumPopulation
        )
      }
      expect(closestBirths(challenge.countries)).toBeGreaterThanOrEqual(closestPair[0])
      expect(closestBirths(challenge.countries)).toBeLessThanOrEqual(closestPair[1])
    }
  })

  it('keeps clear of both dates of a country with two', () => {
    expect(birthGap('LV', 'IN')).toBe(0)
    expect(birthGap('LV', 'UA')).toBe(0)
    expect(birthGap('BR', 'LV')).toBe(1918 - 1822)
  })

  it('falls back to a wider deal on a board too thin for the closest pair', () => {
    const pool = playableCountries({
      regions: ['north-america'],
      difficulty: 'normal',
    } as unknown as Game)
    expect(pickBirthOrder(pool, 'normal')?.countries).toHaveLength(5)
  })

  it('leans on no country often enough to be worth memorising', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const seen = new Map<ISOCountryCode, number>()
      for (let deal = 0; deal < DEALS; deal++) {
        for (const isoCode of pickBirthOrder(worldPool(difficulty), difficulty)!.countries) {
          seen.set(isoCode, (seen.get(isoCode) ?? 0) + 1)
        }
      }
      expect(seen.size, difficulty).toBeGreaterThan(60)
      expect(Math.max(...seen.values()) / DEALS, difficulty).toBeLessThan(0.35)
    }
  })
})
