import { COUNTRIES } from '~~/data/countries.gen'
import { sampleMany } from '~~/lib/arrays'
import { getChallengeDetails } from '~~/lib/challenge-details'
import { formatOrdinal } from '~~/lib/number'
import { sentenceCase } from '~~/lib/strings'
import { getValueByAccessorID } from '~~/lib/values'
import type { GroupChallengeAccessorId } from '~~/types/challenges/group-challenge.type'
import type { ISOCountryCode } from '~~/types/geography.types'

export const STAT_DETECTIVE_TUNING = {
  clues: 5,
  /** Clues that must sit in the world's outer tenth; they close the case. */
  standouts: 2,
  secondsPerClue: 6,
  standoutShare: 0.1,
  /** Closers come from this near the top or bottom where the country has them. */
  headlinePlace: 10,
  /** Openers lean away from the middle of the field. */
  openerShare: 1 / 3,
} as const

/** Stats that tell one story twice; a case holds at most one of each. */
const CLUE_FAMILIES: readonly (readonly GroupChallengeAccessorId[])[] = [
  ['geography.area.total', 'geography.area.land', 'geography.area.water'],
  [
    'people.population',
    'economics.gdpTotal',
    'environment.CO2Emissions',
    'environment.methaneEmissions',
  ],
  [
    'people.medianAge',
    'people.share65Plus',
    'people.childrenPerWoman',
    'people.birthRate',
    'people.populationGrowthRate',
  ],
  ['economics.gdpPerCapita', 'government.humanDevelopmentIndex'],
  ['unemployment.total', 'unemployment.youth'],
  ['environment.renewables', 'energy.fossilFuels'],
  ['religion.atheism', 'religion.believers'],
  ['environment.redListIndex', 'environment.threatenedMammals'],
  [
    'government.amountOfMilitaryConflicts',
    'government.conflictsFought',
    'government.yearsAtWar',
    'government.recentConflicts',
  ],
]

const familyOf = (accessorId: GroupChallengeAccessorId): string =>
  CLUE_FAMILIES.find(family => family.includes(accessorId))?.[0] ?? accessorId

export interface WorldStanding {
  /** The end of the field the country sits nearer. */
  end: 'most' | 'least'
  /** Competition rank from that end: every country on one value shares it. */
  place: number
  /** How many countries hold this exact value, itself included. */
  tied: number
  total: number
}

const fields = new Map<GroupChallengeAccessorId, number[]>()

const fieldOf = (accessorId: GroupChallengeAccessorId): number[] => {
  const known = fields.get(accessorId)
  if (known) return known
  const field = (Object.keys(COUNTRIES) as ISOCountryCode[])
    .map(isoCode => getValueByAccessorID(isoCode, accessorId)?.amount)
    .filter((amount): amount is number => Number.isFinite(amount))
  fields.set(accessorId, field)
  return field
}

/** Where a country stands on one stat among every country that reports it. */
export const worldStanding = (
  isoCode: ISOCountryCode,
  accessorId: GroupChallengeAccessorId
): WorldStanding | undefined => {
  const amount = getValueByAccessorID(isoCode, accessorId)?.amount
  if (amount === undefined || !Number.isFinite(amount)) return undefined
  const field = fieldOf(accessorId)
  const above = field.filter(other => other > amount).length
  const below = field.filter(other => other < amount).length
  return {
    end: above <= below ? 'most' : 'least',
    place: Math.min(above, below) + 1,
    tied: field.length - above - below,
    total: field.length,
  }
}

/** The last slot of the tie band: sharing first place with a hundred others is
 *  not standing out. */
const depth = ({ place, tied }: WorldStanding): number => place + tied - 1

export const isStandout = (standing: WorldStanding): boolean =>
  depth(standing) / standing.total <= STAT_DETECTIVE_TUNING.standoutShare

/** "4th largest population of 194", "Happiest of 147". */
export const standingLine = (
  accessorId: GroupChallengeAccessorId,
  { end, place, tied, total }: WorldStanding
): string | undefined => {
  const marker = getChallengeDetails(accessorId)?.markers?.[end]
  if (!marker) return undefined
  const ranked = place === 1 ? marker : `${formatOrdinal(place)} ${marker}`
  return `${sentenceCase(tied > 1 ? `joint ${ranked}` : ranked)} of ${total}`
}

type Clue = { id: GroupChallengeAccessorId; share: number; standing: WorldStanding }

const vaguestFirst = (clues: Clue[]): GroupChallengeAccessorId[] =>
  clues.sort((a, b) => b.share - a.share).map(clue => clue.id)

/**
 * The clues that make a case against one country, vaguest first: openers, then
 * the standouts with the most extreme last. Undefined when the country has too
 * few standouts among `accessors` to be worth a round.
 */
export const buildStatCase = (
  isoCode: ISOCountryCode,
  accessors: readonly GroupChallengeAccessorId[]
): GroupChallengeAccessorId[] | undefined => {
  const { clues, standouts, openerShare, headlinePlace } = STAT_DETECTIVE_TUNING
  const field: Clue[] = accessors.flatMap(id => {
    const standing = worldStanding(isoCode, id)
    return standing ? [{ id, standing, share: depth(standing) / standing.total }] : []
  })
  const taken = new Set<string>()

  /** `count` clues of distinct families, from the preferred ones while they last. */
  const deal = (from: Clue[], count: number, preferred: (clue: Clue) => boolean): Clue[] => {
    const shuffled = sampleMany(from, from.length)
    const dealt: Clue[] = []
    for (const clue of [
      ...shuffled.filter(preferred),
      ...shuffled.filter(clue => !preferred(clue)),
    ]) {
      if (dealt.length === count) break
      const family = familyOf(clue.id)
      if (taken.has(family)) continue
      taken.add(family)
      dealt.push(clue)
    }
    return dealt
  }

  const closers = deal(
    field.filter(clue => isStandout(clue.standing)),
    standouts,
    clue => depth(clue.standing) <= headlinePlace
  )
  const openers = deal(
    field.filter(clue => !isStandout(clue.standing)),
    clues - standouts,
    clue => clue.share <= openerShare
  )
  if (closers.length + openers.length < clues) return undefined

  return [...vaguestFirst(openers), ...vaguestFirst(closers)]
}
