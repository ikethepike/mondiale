import { COUNTRIES } from '~~/data/countries.gen'
import { CLUB_ROSTERS } from '~~/data/static/club-rosters'
import { TREATIES } from '~~/data/treaties.gen'
import { sampleMany } from '~~/lib/arrays'
import { countryName, getCountry } from '~~/lib/country'
import type { ISOCountryCode } from '~~/types/geography.types'
import { isOrganizationKey, type OrganizationId } from '~~/types/organization.type'
import { TREATY_META, type TreatyId, type TreatyStatus } from '~~/types/treaty.type'

/**
 * How the sheet that lists an odd-one-out question's lit countries orders and
 * groups them (components/challenge/MembershipSheet.vue).
 *
 * Grouping by region was the obvious design and it hands over the answer: every
 * African Union member is African, so a non-African impostor stands alone under
 * its own heading — 100% of AU deals, 80% of EU, 69% of NATO. A first letter
 * carries no membership signal, so a lone row under "P" says nothing.
 *
 * Short rosters get no headings at all: six CSTO members cannot spread over the
 * alphabet, and heading a list that sparse would strand three quarters of its
 * impostors. Flat is safe.
 */

/** Below this a list reads fine as one block and headings are noise — or worse. */
export const MIN_ROWS_FOR_LETTERS = 12

/**
 * Longest lineup worth putting in front of a player. The Convention on the
 * Rights of the Child binds 191 countries; lighting all of them is a lit
 * planet with no question in it, and a roster that long is scrolled past
 * rather than read. Roughly a screen and a half on a phone.
 */
export const MAX_LINEUP = 24

/**
 * Fewest bound countries a question needs to be worth dealing. Below this the
 * lineup is too thin to hide the odd one out among — and unlike the size of
 * the unbound pool, this one matters, because the lineup IS the question: the
 * map tap is gated to it, so nothing outside is ever a legal answer.
 */
export const MIN_LINEUP_BOUND = 4

/**
 * The countries a question actually puts on the board: the odd one out, plus
 * enough of the bound set to hide it in. Sampling keeps a huge instrument
 * playable without changing what is being asked.
 *
 * The odd one out is added LAST and the result sorted, so its position carries
 * no information — appending it to a sampled list would park the answer at the
 * end of every lineup.
 */
export const buildLineup = (
  oddOneOut: ISOCountryCode,
  bound: ISOCountryCode[],
  limit = MAX_LINEUP
): ISOCountryCode[] => {
  const others = bound.filter(isoCode => isoCode !== oddOneOut)
  const kept = others.length > limit - 1 ? sampleMany(others, limit - 1) : others
  return [...kept, oddOneOut].sort((a, b) =>
    countryName(getCountry(a)).localeCompare(countryName(getCountry(b)))
  )
}

/** Is the country on the club's books? The one membership test. */
export const isMemberOf = (isoCode: ISOCountryCode, organization: OrganizationId): boolean =>
  COUNTRIES[isoCode].membership.some(entry => entry.id === organization)

/** Its standing in the club is in dispute, so no answer may turn on it. */
export const isContestedMember = (isoCode: ISOCountryCode, organization: OrganizationId): boolean =>
  !!CLUB_ROSTERS[organization].contested?.includes(isoCode)

export const membersOf = (organization: OrganizationId): ISOCountryCode[] =>
  (Object.keys(COUNTRIES) as ISOCountryCode[]).filter(isoCode => isMemberOf(isoCode, organization))

/** How many countries belong worldwide — the scale a sampled lineup hides. */
export const organizationSize = (organization: OrganizationId): number =>
  membersOf(organization).length

/** The clubs a country IS in — what the odd one out belongs to instead. */
export const organizationsOf = (isoCode: ISOCountryCode): OrganizationId[] =>
  COUNTRIES[isoCode].membership.map(entry => entry.id).filter(isOrganizationKey)

/**
 * The instrument's standing census: how many countries are bound, how many
 * signed and stopped there, how many walked out, and how many never came at
 * all.
 *
 * This is the texture a club question has no equivalent for — you are in the
 * EU or you are not, but a treaty has four ways to stand toward it, and the
 * odd-one-out's own standing only means something against the spread.
 */
export interface TreatyCensus {
  party: number
  signatory: number
  withdrawn: number
  absent: number
}

export const treatyCensus = (treaty: TreatyId): TreatyCensus => {
  const statuses = TREATIES[treaty] ?? {}
  const countryCount = Object.keys(COUNTRIES).length
  const counted = (standing: TreatyStatus['standing']) =>
    Object.values(statuses).filter(status => status?.standing === standing).length
  const party = counted('party')
  const signatory = counted('signatory')
  const withdrawn = counted('withdrawn')
  return {
    party,
    signatory,
    withdrawn,
    // Not in the table at all — the silent majority on a thin instrument
    absent: Math.max(0, countryCount - party - signatory - withdrawn),
  }
}

/** How many countries the instrument actually binds. */
export const treatyPartyCount = (treaty: TreatyId): number => treatyCensus(treaty).party

/**
 * Instruments in the same family the holdout IS bound by — the counterweight
 * to "never joined this one", and the reason the miss teaches something.
 */
export const familyPeersBinding = (treaty: TreatyId, isoCode: ISOCountryCode): TreatyId[] => {
  const { family } = TREATY_META.find(entry => entry.id === treaty) ?? {}
  if (!family) return []
  return TREATY_META.filter(
    peer =>
      peer.id !== treaty &&
      peer.family === family &&
      TREATIES[peer.id]?.[isoCode]?.standing === 'party'
  ).map(peer => peer.id)
}

/** The grouping key: first letter of the displayed name. */
export const groupKey = (isoCode: ISOCountryCode) =>
  countryName(getCountry(isoCode)).slice(0, 1).toUpperCase()

export interface LetterGroup {
  letter: string
  isoCodes: ISOCountryCode[]
}

/**
 * Alphabetical, split into letter buckets once the list earns them. A stable
 * order matters: a player who scrolls away and back keeps their place.
 */
export const groupByLetter = (isoCodes: ISOCountryCode[], headings: boolean): LetterGroup[] => {
  const sorted = [...isoCodes].sort((a, b) =>
    countryName(getCountry(a)).localeCompare(countryName(getCountry(b)))
  )
  if (!headings) return sorted.length ? [{ letter: '', isoCodes: sorted }] : []

  const groups: LetterGroup[] = []
  for (const isoCode of sorted) {
    const letter = groupKey(isoCode)
    const last = groups[groups.length - 1]
    if (last?.letter === letter) last.isoCodes.push(isoCode)
    else groups.push({ letter, isoCodes: [isoCode] })
  }
  return groups
}
