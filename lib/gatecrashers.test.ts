import { describe, expect, it } from 'vitest'
import { COUNTRIES } from '~~/data/countries.gen'
import { CLUB_ROSTERS } from '~~/data/static/club-rosters'
import { CLUB_OUTSIDERS } from '~~/data/static/gatecrashers'
import { shuffleArray } from '~~/lib/arrays'
import { playableCountries } from '~~/lib/game-rules'
import {
  countsAtDoor,
  GATECRASHER_TUNING,
  gatecrasherDoors,
  gatecrashers,
  outsiderNote,
  pickGatecrashers,
  replayDoor,
} from '~~/lib/gatecrashers'
import { isContestedMember, isMemberOf } from '~~/lib/odd-one-out'
import type { GatecrashersChallenge } from '~~/types/challenges/final-challenge.type'
import type { Game } from '~~/types/game.types'
import { ISOCountryCodes } from '~~/data/iso-codes.gen'
import type { ISOCountryCode } from '~~/types/geography.types'
import type { OrganizationId } from '~~/types/organization.type'

const DEALS = 1000
const poolFor = (difficulty: Game['difficulty'], regions: Game['regions'] = []) =>
  playableCountries({ regions, difficulty } as unknown as Game)
const clubs = Object.keys(CLUB_ROSTERS) as OrganizationId[]

const DOOR: GatecrashersChallenge = {
  _type: 'gatecrashers-challenge',
  organization: 'eu',
  lineup: ['NO', 'FR', 'PL', 'CH', 'SE', 'GB', 'ES', 'DE'],
  slips: 1,
}

describe('the club rosters', () => {
  it('are what every country is stamped with', () => {
    for (const isoCode of ISOCountryCodes) {
      expect(
        COUNTRIES[isoCode].membership.map(entry => entry.id),
        isoCode
      ).toEqual(clubs.filter(club => CLUB_ROSTERS[club].members.includes(isoCode)))
    }
  })

  it('hold the sizes the clubs report', () => {
    const sizes = Object.fromEntries(clubs.map(club => [club, CLUB_ROSTERS[club].members.length]))
    expect(sizes).toEqual({
      eu: 27,
      au: 54,
      nato: 32,
      csto: 6,
      opec: 11,
      oecd: 38,
      schengen: 29,
      asean: 11,
      brics: 10,
      g20: 19,
      mercosur: 5,
      'arab-league': 22,
    })
  })

  it('give a reason only to real, undisputed outsiders', () => {
    for (const [club, notes] of Object.entries(CLUB_OUTSIDERS) as [OrganizationId, object][]) {
      for (const isoCode of Object.keys(notes) as ISOCountryCode[]) {
        expect(COUNTRIES[isoCode], isoCode).toBeDefined()
        expect(isMemberOf(isoCode, club), `${isoCode} in ${club}`).toBe(false)
        expect(isContestedMember(isoCode, club), `${isoCode} in ${club}`).toBe(false)
      }
    }
  })
})

describe('pickGatecrashers', () => {
  it('deals three explained outsiders among undisputed members', () => {
    for (const difficulty of ['normal', 'hard'] as const) {
      const pool = poolFor(difficulty)
      for (let deal = 0; deal < DEALS / 4; deal++) {
        const challenge = pickGatecrashers(pool, difficulty)!
        const { organization, within, lineup } = challenge
        const crashers = gatecrashers(challenge)
        expect(new Set(lineup).size).toBe(GATECRASHER_TUNING.lineup)
        expect(crashers).toHaveLength(GATECRASHER_TUNING.crashers)
        expect(crashers.every(isoCode => outsiderNote(organization, isoCode))).toBe(true)
        expect(lineup.some(isoCode => isContestedMember(isoCode, organization))).toBe(false)
        expect(!!within).toBe(difficulty === 'hard')
        if (within) expect(lineup.every(isoCode => isMemberOf(isoCode, within))).toBe(true)
      }
    }
  })

  it('asks a plain question on a hard board too small to cross two clubs', () => {
    const doors = gatecrasherDoors(poolFor('hard', ['south-america']), 'hard')
    expect(doors.map(door => [door.organization, door.within])).toEqual([['mercosur', undefined]])
  })

  // The old club question fell to "tap the country from the rarest region" 41% of the time.
  it('does not give the answer away by geography', () => {
    for (const difficulty of ['normal', 'hard'] as const) {
      const pool = poolFor(difficulty)
      let wins = 0
      for (let deal = 0; deal < DEALS; deal++) {
        const challenge = pickGatecrashers(pool, difficulty)!
        const company = (isoCode: ISOCountryCode) =>
          challenge.lineup.filter(other => COUNTRIES[other].region === COUNTRIES[isoCode].region)
            .length
        const taps = shuffleArray([...challenge.lineup]).sort((a, b) => company(a) - company(b))
        const run = taps.reduce<ISOCountryCode[]>((picks, isoCode) => {
          const { won, lost } = replayDoor(challenge, picks)
          return won || lost ? picks : [...picks, isoCode]
        }, [])
        if (replayDoor(challenge, run).won) wins++
      }
      expect(wins / DEALS, difficulty).toBeLessThan(0.2)
    }
  })
})

describe('replayDoor', () => {
  it('is won when everyone uninvited is caught, one slip included', () => {
    expect(replayDoor(DOOR, ['NO', 'CH']).won).toBe(false)
    expect(replayDoor(DOOR, ['GB', 'NO', 'CH'])).toMatchObject({ won: true, slips: [] })
    expect(replayDoor(DOOR, ['NO', 'FR', 'GB', 'CH'])).toMatchObject({ won: true, slips: ['FR'] })
  })

  it('is lost on the second slip, whatever follows', () => {
    expect(replayDoor(DOOR, ['FR', 'NO', 'PL'])).toMatchObject({ won: false, lost: true })
    expect(replayDoor(DOOR, ['FR', 'PL', 'NO', 'CH', 'GB']).won).toBe(false)
  })

  it('counts no country twice, and nobody who is not at the door', () => {
    expect(replayDoor(DOOR, ['FR', 'FR', 'TR']).lost).toBe(false)
    expect(countsAtDoor(DOOR, ['FR'], 'FR')).toBe(false)
    expect(countsAtDoor(DOOR, [], 'TR')).toBe(false)
    expect(countsAtDoor(DOOR, ['FR'], 'NO')).toBe(true)
  })
})
