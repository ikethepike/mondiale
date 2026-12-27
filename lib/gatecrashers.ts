import { COUNTRIES } from '~~/data/countries.gen'
import { CLUB_ROSTERS } from '~~/data/static/club-rosters'
import { CLUB_OUTSIDERS } from '~~/data/static/gatecrashers'
import { sample, sampleMany, shuffleArray } from '~~/lib/arrays'
import { isContestedMember, isMemberOf } from '~~/lib/odd-one-out'
import type { GatecrashersChallenge } from '~~/types/challenges/final-challenge.type'
import type { GameDifficulty } from '~~/types/game.types'
import type { ISOCountryCode } from '~~/types/geography.types'
import type { OrganizationId } from '~~/types/organization.type'

export const GATECRASHER_TUNING = {
  lineup: 8,
  crashers: 3,
  slips: 1,
  /** Fewest outsiders a door needs on the board, so it never deals the same answer twice running. */
  minimumOutsiders: 4,
}

interface Door {
  organization: OrganizationId
  /** Everyone at the door already belongs to this second club. */
  within?: OrganizationId
  members: ISOCountryCode[]
  outsiders: ISOCountryCode[]
}

/** Why a country is outside the club, for every outsider the mode can deal. */
export const outsiderNote = (
  organization: OrganizationId,
  isoCode: ISOCountryCode
): string | undefined => CLUB_OUTSIDERS[organization]?.[isoCode]

const isSettledMember = (isoCode: ISOCountryCode, organization: OrganizationId) =>
  isMemberOf(isoCode, organization) && !isContestedMember(isoCode, organization)

const clubDoor = (pool: readonly ISOCountryCode[], organization: OrganizationId): Door => ({
  organization,
  members: pool.filter(isoCode => isSettledMember(isoCode, organization)),
  outsiders: pool.filter(
    isoCode =>
      outsiderNote(organization, isoCode) &&
      !isMemberOf(isoCode, organization) &&
      !isContestedMember(isoCode, organization)
  ),
})

const crossDoor = (door: Door, within: OrganizationId): Door => ({
  organization: door.organization,
  within,
  members: door.members.filter(isoCode => isSettledMember(isoCode, within)),
  outsiders: door.outsiders.filter(isoCode => isSettledMember(isoCode, within)),
})

const isDealable = ({ members, outsiders }: Door): boolean =>
  members.length >= GATECRASHER_TUNING.lineup - GATECRASHER_TUNING.crashers &&
  outsiders.length >= GATECRASHER_TUNING.minimumOutsiders

const CLUBS = Object.keys(CLUB_ROSTERS) as OrganizationId[]
const DOOR_CLUBS = Object.keys(CLUB_OUTSIDERS) as OrganizationId[]

const clubDoors = (pool: readonly ISOCountryCode[]): Door[] =>
  DOOR_CLUBS.map(organization => clubDoor(pool, organization)).filter(isDealable)

export const canDealGatecrashers = (pool: readonly ISOCountryCode[]): boolean =>
  clubDoors(pool).length > 0

/** Every question this board can ask: hard crosses two clubs wherever it can. */
export const gatecrasherDoors = (
  pool: readonly ISOCountryCode[],
  difficulty: GameDifficulty
): Door[] => {
  const doors = clubDoors(pool)
  if (difficulty !== 'hard') return doors
  const crossed = doors
    .flatMap(door =>
      CLUBS.filter(within => within !== door.organization).map(within => crossDoor(door, within))
    )
    .filter(isDealable)
  return crossed.length ? crossed : doors
}

/** Real members to stand beside the crashers, from the same regions first: a lone
 *  Asian country in a European queue would give itself away on the map. */
const pickCompany = (
  crashers: readonly ISOCountryCode[],
  members: readonly ISOCountryCode[],
  count: number
): ISOCountryCode[] => {
  const waiting = shuffleArray([...members])
  const company: ISOCountryCode[] = []
  for (const crasher of crashers) {
    const beside = waiting.findIndex(
      isoCode => COUNTRIES[isoCode].region === COUNTRIES[crasher].region
    )
    if (beside >= 0) company.push(...waiting.splice(beside, 1))
  }
  return [...company, ...waiting].slice(0, count)
}

export const pickGatecrashers = (
  pool: readonly ISOCountryCode[],
  difficulty: GameDifficulty
): GatecrashersChallenge | undefined => {
  const doors = gatecrasherDoors(pool, difficulty)
  // The club first, then its door: some clubs pair with many more than others.
  const organization = sample([...new Set(doors.map(door => door.organization))])
  const door = sample(doors.filter(candidate => candidate.organization === organization))
  if (!door) return undefined
  const { lineup, crashers: count, slips } = GATECRASHER_TUNING
  const crashers = sampleMany(door.outsiders, count)
  return {
    _type: 'gatecrashers-challenge',
    organization: door.organization,
    ...(door.within && { within: door.within }),
    lineup: shuffleArray([...crashers, ...pickCompany(crashers, door.members, lineup - count)]),
    slips,
  }
}

/** The countries at the door that are not on the club's list. */
export const gatecrashers = ({
  lineup,
  organization,
}: Pick<GatecrashersChallenge, 'lineup' | 'organization'>): ISOCountryCode[] =>
  lineup.filter(isoCode => !isMemberOf(isoCode, organization))

/** Replays the taps: each turns a gatecrasher away, or is a slip on a real member. */
export const replayDoor = (
  challenge: GatecrashersChallenge,
  picks: readonly ISOCountryCode[]
): { caught: ISOCountryCode[]; slips: ISOCountryCode[]; won: boolean; lost: boolean } => {
  const crashers = gatecrashers(challenge)
  const tapped = [...new Set(picks)].filter(isoCode => challenge.lineup.includes(isoCode))
  const caught = tapped.filter(isoCode => crashers.includes(isoCode))
  const slips = tapped.filter(isoCode => !crashers.includes(isoCode))
  const lost = slips.length > challenge.slips
  return { caught, slips, won: !lost && caught.length === crashers.length, lost }
}

/** A stranger to the door, or someone already judged at it, is no answer at all. */
export const countsAtDoor = (
  challenge: GatecrashersChallenge,
  picks: readonly ISOCountryCode[],
  isoCode: ISOCountryCode
): boolean => challenge.lineup.includes(isoCode) && !picks.includes(isoCode)
