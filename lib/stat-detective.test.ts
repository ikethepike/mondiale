import { describe, expect, it } from 'vitest'
import { COUNTRIES } from '~~/data/countries.gen'
import { getChallengeDetails } from '~~/lib/challenges'
import {
  buildStatCase,
  isStandout,
  STAT_DETECTIVE_TUNING,
  standingLine,
  worldStanding,
} from '~~/lib/stat-detective'
import { GROUP_CHALLENGE_ACCESSOR_IDS } from '~~/types/challenges/group-challenge.type'
import type { ISOCountryCode } from '~~/types/geography.types'

const ISO_CODES = Object.keys(COUNTRIES) as ISOCountryCode[]
const { clues, standouts } = STAT_DETECTIVE_TUNING

describe('stat detective cases', () => {
  it('closes every case on its standouts, the most extreme last', () => {
    for (const isoCode of ISO_CODES) {
      for (let deal = 0; deal < 5; deal++) {
        const dealt = buildStatCase(isoCode, GROUP_CHALLENGE_ACCESSOR_IDS)
        if (!dealt) continue
        expect(new Set(dealt).size, isoCode).toBe(clues)

        const standings = dealt.map(id => worldStanding(isoCode, id)!)
        expect(standings.map(isStandout), isoCode).toEqual(
          dealt.map((_, index) => index >= clues - standouts)
        )
        const [penultimate, last] = standings
          .slice(-2)
          .map(({ place, tied, total }) => (place + tied - 1) / total)
        expect(last, isoCode).toBeLessThanOrEqual(penultimate!)
      }
    }
  })

  it('can make a case against nearly every country', () => {
    const caseless = ISO_CODES.filter(
      isoCode => !buildStatCase(isoCode, GROUP_CHALLENGE_ACCESSOR_IDS)
    )
    expect(caseless.length, caseless.join(' ')).toBeLessThanOrEqual(6)
  })

  it('never tells one story twice', () => {
    const ages = ['people.medianAge', 'people.share65Plus', 'people.birthRate'] as const
    for (let deal = 0; deal < 50; deal++) {
      const dealt = buildStatCase('NE', GROUP_CHALLENGE_ACCESSOR_IDS)!
      expect(dealt.filter(id => (ages as readonly string[]).includes(id)).length).toBeLessThan(2)
    }
  })

  it('refuses a case without enough standouts', () => {
    expect(buildStatCase('SE', ['people.population'])).toBeUndefined()
  })
})

describe('worldStanding', () => {
  it('ranks from the nearer end', () => {
    expect(worldStanding('RU', 'geography.area.total')).toMatchObject({ end: 'most', place: 1 })
    expect(worldStanding('MC', 'geography.area.total')?.end).toBe('least')
  })

  it('does not call a crowded first place a standout', () => {
    const standing = worldStanding('SE', 'energy.electricityAccess')!
    expect(standing.place).toBe(1)
    expect(standing.tied).toBeGreaterThan(20)
    expect(isStandout(standing)).toBe(false)
  })

  it('reads as a sentence', () => {
    const line = (place: number, tied: number) =>
      standingLine('people.population', { end: 'most', place, tied, total: 194 })
    expect(line(1, 1)).toBe('Largest population among 194')
    expect(line(4, 1)).toBe('4th largest population among 194')
    expect(line(4, 2)).toBe('Joint 4th largest population among 194')
  })

  it('names its measure, never a bare unit', () => {
    for (const id of GROUP_CHALLENGE_ACCESSOR_IDS) {
      const markers = getChallengeDetails(id)?.markers
      for (const marker of [markers?.most, markers?.least]) {
        expect(marker, id).not.toMatch(/^\w+ (percent|litres|kilometers|rate|use|deaths|species)$/)
      }
    }
  })
})
