import { COUNTRIES } from '~~/data/countries.gen'
import { LEADERS } from '~~/data/leaders.gen'
import type { ISOCountryCode } from '~~/types/geography.types'
import type { CountryLeaders, LeaderProfile, LeaderRole } from '~~/types/leader.types'
import { mentionsCountry } from './country'
import { LEADER_ROLES, officeState, ROLE_BY_OFFICE } from './offices'
import { editDistance, listJoin } from './strings'

export type { LeaderProfile }

const LEADER_TITLE_NOISE = new Set([
  'the',
  'king',
  'queen',
  'president',
  'prime',
  'minister',
  'chancellor',
  'taoiseach',
  'interim',
  'caretaker',
  'transition',
  'transitional',
  'general',
  'leader',
])

/** Name tokens robust to titles, diacritics and punctuation. A particle is
 *  also read fused to its neighbour, so "el-Sisi" meets the factbook's "ELSISI". */
const leaderNameTokens = (name: string) => {
  const words = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z]+/)
    .filter(word => word && !LEADER_TITLE_NOISE.has(word))
  const fused = words
    .slice(1)
    .map((word, index) => [words[index]!, word])
    .filter(([left, right]) => Math.min(left.length, right.length) < 3)
    .map(([left, right]) => left + right)
  return [...words, ...fused].filter(token => token.length >= 3)
}

/**
 * Same person? Tokens match fuzzily (Christodoulidis≈Christodoulides,
 * Tiani≈Tchiani — transliterations drift between sources). The ONE leader
 * name matcher: quiz dealing and reveal copy select through the same ruler.
 */
export const leaderNamesOverlap = (a?: string, b?: string): boolean => {
  if (!a || !b) return false
  const aTokens = leaderNameTokens(a)
  const bTokens = leaderNameTokens(b)
  return aTokens.some(tokenA =>
    bTokens.some(tokenB => {
      const budget = Math.min(tokenA.length, tokenB.length) >= 6 ? 2 : 1
      return editDistance(tokenA, tokenB, budget) <= budget
    })
  )
}

/**
 * The POLITICAL leader to surface for a country — never a ceremonial
 * figurehead by accident, and the ONE selector, so the quiz dealer and the
 * reveal can't disagree. Selection order:
 *  1. `executivePower` — polity's answer to exactly this question, decided
 *     from each country's own constitutional description rather than guessed
 *     from a title. Measured across 192 countries it agrees with the rules
 *     below on 173 and is right on 16 of the 19 disagreements: Egypt's
 *     el-Sisi, Malaysia's Anwar, Portugal's Montenegro, Liechtenstein's Haas,
 *     Eswatini's Mswati III, Togo's Gnassingbé and Sierra Leone's Bio were all
 *     being passed over for someone who does not govern.
 *  2. The role whose name matches the factbook's `government.leader`
 *     (fuzzy — transliterations drift between sources).
 *  3. The role the factbook's TITLE names ("Prime Minister…" → government,
 *     "President/King…" → state).
 *  4. Head of government — the political office by construction; defaulting
 *     to head of state was how Thailand dealt its king.
 *
 * Rules 2-4 stay because they answer for countries polity omits, and because
 * `executivePower` names an OFFICE that may be empty: Sierra Leone's executive
 * is its president and polity records no head of government at all, so a rule
 * that only read the field would return nothing. Where the office it names has
 * no holder, the older chain still decides.
 */
export const politicalLeader = (isoCode: ISOCountryCode): LeaderProfile | undefined => {
  const entry = LEADERS[isoCode]
  if (!entry) return undefined
  const state = entry.headOfState
  const government = entry.headOfGovernment
  if (!state && !government) return undefined

  // polity decided this from the country's own constitutional description, so
  // it is asked first. `collective` names no single person — Switzerland's
  // Federal Council governs as a body — and falls through to the rules below,
  // which pick somebody displayable rather than nobody.
  const byPower =
    entry.executivePower === 'head_of_state'
      ? state
      : entry.executivePower === 'head_of_government'
        ? government
        : undefined
  if (byPower) return byPower

  const factbookLeader = COUNTRIES[isoCode]?.government?.leader ?? ''

  const named = [state, government].find(role => leaderNamesOverlap(role?.name, factbookLeader))
  const byTitle = /prime minister|chancellor|taoiseach|premier/i.test(factbookLeader)
    ? government
    : /president|king|queen|emir|sultan|emperor|pope/i.test(factbookLeader)
      ? state
      : undefined

  return named ?? byTitle ?? government ?? state
}

/**
 * The best one-line title for a leader. Wikidata's P39 office often resolves to
 * a legislative SEAT ("member of the German Bundestag") that outranks the real
 * executive office by start date — so when the `office` looks like a seat, fall
 * back to the authoritative `description` ("Prime Minister of France since
 * 2025"), trimmed of its trailing "since YEAR" (we show tenure separately).
 */
const SEAT_OFFICE = /member of|parliament|bundestag|congress|assembly|senate|deputy of/i

export const leaderTitle = (leader: LeaderProfile): string | undefined => {
  if (leader.office && !SEAT_OFFICE.test(leader.office)) return leader.office
  if (leader.description) {
    // "Prime Minister of France since 2025" → "Prime Minister of France"
    const trimmed = leader.description.replace(/\s+since\s+\d{4}.*$/i, '').trim()
    // Skip bare biographical descriptions ("French politician") — only use the
    // description as a title when it actually names an office.
    if (
      /president|minister|chancellor|monarch|king|queen|emir|premier|leader|governor|sultan|pope|chief/i.test(
        trimmed
      )
    ) {
      return trimmed
    }
  }
  return leader.office
}

/**
 * The leader as a `government.leader`-phrased prompt names them: the
 * political leader, but only when the profile is the SAME person the
 * factbook string phrases — a drifted profile would hint the wrong face or
 * party. Any surface hinting against a phrased leader selects through here.
 */
export const phrasedLeader = (isoCode: ISOCountryCode): LeaderProfile | undefined => {
  const profile = politicalLeader(isoCode)
  const phrased = COUNTRIES[isoCode]?.government?.leader
  return profile && leaderNamesOverlap(profile.name, phrased) ? profile : undefined
}

/** A profile naming a body (Haiti's Transitional Presidential Council) or a
 *  pair (San Marino's Captains Regent) rather than one person. */
const COLLECTIVE_NAME = /\b(?:council|committee|junta|presidency|directorate)\b|\s(?:and|&)\s/i

const isCoHeld = (leader: LeaderProfile) => !!leader.coHolders?.length

/** Everyone holding the office, as equals: "Daniel Ortega and Rosario Murillo". */
export const leaderNames = (leader: LeaderProfile): string =>
  listJoin([leader.name, ...(leader.coHolders ?? [])])

/** "since 2019 · 6 yrs", or nothing — a tenure and a birth year describe one
 *  person, so neither is printed beside an office several people hold. */
export const leaderTenure = (leader: LeaderProfile): string | undefined => {
  if (!leader.sinceYear || isCoHeld(leader)) return undefined
  const years = new Date().getFullYear() - leader.sinceYear
  return years >= 1
    ? `since ${leader.sinceYear} · ${years} yr${years === 1 ? '' : 's'}`
    : `since ${leader.sinceYear}`
}

export const leaderBirth = (leader: LeaderProfile): string | undefined =>
  leader.bornYear && !isCoHeld(leader) ? `b. ${leader.bornYear}` : undefined

/**
 * The leader every leader quiz deals, names, pictures and hints. It is
 * `politicalLeader`'s own profile, so the reveal headlines whoever the question
 * asked about, but only when that profile is one person: a collective executive
 * ("Which country is led by the Swiss Federal Council?") asks about nobody and
 * usually names its own country, so the country sits the quiz out.
 */
export const quizLeader = (isoCode: ISOCountryCode): LeaderProfile | undefined => {
  const entry = LEADERS[isoCode]
  if (!entry || entry.executivePower === 'collective') return undefined
  // `politicalLeader` falls back to the other office, who is not in charge.
  const governing = entry.executivePower && ROLE_BY_OFFICE[entry.executivePower]
  if (governing && entry.vacant?.includes(governing)) return undefined
  const leader = politicalLeader(isoCode)
  return leader && !isCoHeld(leader) && !COLLECTIVE_NAME.test(leader.name) ? leader : undefined
}

/** Wikidata's stand-in for a partyless politician; never a real answer. */
export const INDEPENDENT = 'independent politician'

/**
 * A leader's party as a view prints it, or nothing at all.
 *
 * Wikidata files a partyless leader under a phrase that says less than silence
 * does. "Independent" is technically true of Zelenskyy — Ukraine's presidents
 * conventionally suspend party membership on taking office — but a card that
 * prints it invites the reader to conclude he has no party behind him, when
 * Servant of the People holds 254 of the chamber's seats. The honest move is
 * to drop the row: a leader with no party to name simply gets no party line.
 *
 * The one place that call is made, so a hint chip and a reveal card can never
 * disagree about whether a leader HAS a party.
 */
export const partyLabel = (party: string): string | undefined =>
  party === INDEPENDENT ? undefined : party

/**
 * Short on-screen facts for a leader quiz option (easy/normal modes): party
 * and tenure start. Never the office — "President of France" answers the
 * question outright, while a party and a start year merely narrow it. The
 * party gets the same treatment when it names its own country or people
 * ("United Seychelles Party", "Congolese Party of Labour").
 */
export const leaderHintFacts = (leader: LeaderProfile, isoCode: ISOCountryCode): string[] => {
  const facts: string[] = []
  const party = leader.party ? partyLabel(leader.party) : undefined
  if (party && !mentionsCountry(party, isoCode)) facts.push(party)
  if (leader.sinceYear) facts.push(`in office since ${leader.sinceYear}`)
  return facts
}

/**
 * Is this exact name one of the country's leader roles? Shared leaders are
 * real — Charles III reigns over 14 realms, Macron co-rules Andorra — so a
 * portrait question must never offer two countries the same person leads.
 */
export const countryLedBy = (isoCode: ISOCountryCode, name: string): boolean => {
  const entry = LEADERS[isoCode]
  return [entry?.headOfState, entry?.headOfGovernment].some(
    leader => leader?.name === name || leader?.coHolders?.includes(name)
  )
}

export interface OfficeLine {
  role: 'Head of state' | 'Head of government'
  /** Who holds it, or that nobody does. */
  label: string
  leader?: LeaderProfile
}

const ROLE_LABELS: { [role in LeaderRole]: OfficeLine['role'] } = {
  headOfState: 'Head of state',
  headOfGovernment: 'Head of government',
}

/**
 * Each distinct office of a country and who holds it. A vacant or unrecorded
 * office gets a line saying so; a head of government who is only the head of
 * state again gets none.
 */
export const officeLines = (entry: CountryLeaders | undefined): OfficeLine[] => {
  if (!entry) return []
  return LEADER_ROLES.flatMap((role): OfficeLine[] => {
    const leader = entry[role]
    const line = { role: ROLE_LABELS[role] }
    switch (officeState(role, leader, entry.vacant)) {
      case 'vacant':
        return [{ ...line, label: 'Vacant' }]
      case 'unknown':
        return [{ ...line, label: 'Unknown' }]
      case 'not-separate':
        return []
      case 'held':
        if (!leader) return []
        if (role === 'headOfGovernment' && leader.name === entry.headOfState?.name) return []
        return [{ ...line, label: leaderNames(leader), leader }]
    }
  })
}

export const leaderRoles = (isoCode: ISOCountryCode): OfficeLine[] => officeLines(LEADERS[isoCode])
