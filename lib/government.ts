import {
  benchMembers,
  benchStandings,
  chambersWithGovernment,
  chamberName,
  chamberSeats,
  governingParty,
  partiesOf,
  partyIdeology,
  partySpectrum,
  SPECTRUM_BANDS,
  type Bench,
  type Spectrum,
} from './parties'
import { playableCountries } from './game-rules'
import { sample, sampleMany, shuffleArray } from './arrays'
import { formatNumber } from './number'
import { clampScore } from './scoring'
import type { GameDifficulty, GameRules } from '~~/types/game.types'
import type { ISOCountryCode } from '~~/types/geography.types'
import type { PartyMember } from '~~/types/party.types'

/**
 * The Government round's rules — one country asked three questions that build
 * on each other:
 *
 *   1. `party`  — which party governs? (logos, one is the answer)
 *   2. `seats`  — how large is it? (the chamber, colourless, drag to the block)
 *   3. `sides`  — who else is with them? (sort the rest into government/opposition)
 *
 * Both ends import this: the dealer builds the round from it, the view draws
 * from the dealt payload, and the server grades with the same scorer. A beat
 * whose answer the view re-derived would eventually disagree with the grade.
 */

/** A chamber under this many benches has no shape worth reading. */
export const MIN_BENCHES = 3

export const GOVERNMENT_BEATS = ['party', 'seats', 'sides'] as const
export type GovernmentBeat = (typeof GOVERNMENT_BEATS)[number]

/**
 * Where the round's answers live between the deal and the reveal.
 *
 * They cannot ride the challenge: everything on `Game` reaches every socket in
 * the room, so a client with the devtools open could read the governing party
 * off beat 1 and win the round three times over. Same player-secret pattern as
 * the manhunt trail — a side key the engine reads and only the reveal spends.
 */
export const governmentKey = (gameId: string, roundIndex: number) =>
  `${gameId}:government:${roundIndex}`

/**
 * Logos offered in beat 1. The impostors are real parties from the SAME
 * chamber, so the question is "who governs here", never "which of these is a
 * party" — a wrong option that belongs to another country is a giveaway.
 */
export const PARTY_OPTIONS: { [difficulty in GameDifficulty]: number } = {
  easy: 4,
  normal: 5,
  hard: 7,
}

/** Under this the row is a coin flip rather than a question. */
export const MIN_PARTY_OPTIONS = 3

/**
 * Seat blocks offered in beat 2. The chamber is drawn colourless and split into
 * contiguous blocks; one holds the governing party's true share.
 */
export const SEAT_BLOCKS: { [difficulty in GameDifficulty]: number } = {
  easy: 3,
  normal: 4,
  hard: 5,
}

/**
 * Benches a player sorts in beat 3. Sorting a 12-bench chamber is data entry,
 * not a question, so the largest few carry it — they are also the ones whose
 * allegiance is worth knowing.
 */
export const SORTED_BENCHES: { [difficulty in GameDifficulty]: number } = {
  easy: 3,
  normal: 4,
  hard: 5,
}

/** Points a beat can pay. Beat 1 is the premise the other two rest on. */
export const BEAT_POINTS: { [beat in GovernmentBeat]: number } = {
  party: 3,
  seats: 3,
  sides: 4,
}

/** Seconds each beat runs for. */
export const BEAT_SECONDS: { [beat in GovernmentBeat]: number } = {
  party: 20,
  seats: 25,
  sides: 35,
}

export interface GovernmentOption {
  name: string
  logo?: string
  color?: string
  /** Its ideology, revealed after the answer — the teaching half of the beat. */
  ideology?: string
  /** Transnational family (EPP, Progressive Alliance), revealed with it. */
  grouping?: string
}

export interface GovernmentBench {
  name: string
  seats: number
  share: number
  color?: string
  logo?: string
  /** Where it truly stands — the answer to beat 3, never sent before reveal. */
  standing: 'government' | 'backing' | 'opposition'
}

export interface GovernmentDeal {
  country: ISOCountryCode
  /** The house the arc draws — "Sejm", "Bundestag". */
  chamber?: string
  totalSeats: number
  /** Beat 1's options, shuffled; exactly one matches `governingParty`. */
  options: GovernmentOption[]
  governingParty: string
  /** Beat 2's blocks, as seat counts; exactly one is the true share. */
  blocks: number[]
  governingSeats: number
  /** Every bench in seating order, left to right — the arc as drawn. */
  benches: GovernmentBench[]
  /** Beat 3's benches, by name — the ones the player sorts. */
  sorted: string[]
  /** The government holds less than half the house. */
  minority: boolean
  /** Government plus backers, when a supply deal carries it past its own
   *  seats — the number that explains how a minority governs at all. */
  backedSeats?: number
}

const asOption = (bench: Bench): GovernmentOption => ({
  name: bench.name,
  ...(bench.party?.logo ? { logo: bench.party.logo } : {}),
  ...(bench.party?.colors?.[0] ? { color: `#${bench.party.colors[0]}` } : {}),
  ...(partyIdeology(bench.party) ? { ideology: partyIdeology(bench.party) } : {}),
  ...(bench.groupings?.[0] ? { grouping: bench.groupings[0] } : {}),
})

/**
 * Beat 2's blocks, sorted ascending. The true share is one of them; the decoys
 * are proportional rather than absolute, because ±8 seats is a rounding error
 * in a 630-seat Bundestag and the whole question in a 60-seat chamber.
 *
 * How many decoys sit BELOW the truth is drawn per chamber rather than fixed.
 * A fixed spread put the answer third from the left in fifteen of sixteen
 * chambers, which is a rule a player can learn instead of the politics.
 */
const seatBlocks = (
  truth: number,
  total: number,
  count: number,
  random: () => number = Math.random
): number[] => {
  const below = Math.floor(random() * count)
  const blocks = new Set<number>([truth])
  const shrink = [0.75, 0.55, 0.35, 0.2]
  const grow = [1.35, 1.8, 2.4, 3.1]

  const add = (factor: number) => {
    const decoy = Math.max(1, Math.min(total, Math.round(truth * factor)))
    if (decoy !== truth) blocks.add(decoy)
  }
  for (let index = 0; index < below; index += 1) add(shrink[index] ?? 0.15)
  for (let index = 0; blocks.size < count && index < grow.length; index += 1) add(grow[index]!)
  // A tiny governing bloc collapses its proportional decoys onto the truth, and
  // a huge one runs out of room above; walk outward until the options are
  // distinct either way.
  for (let step = 1; blocks.size < count && step <= total; step += 1) {
    if (truth + step <= total) blocks.add(truth + step)
    if (blocks.size < count && truth - step >= 1) blocks.add(truth - step)
  }
  return [...blocks].sort((a, b) => a - b)
}

const buildDeal = (
  country: ISOCountryCode,
  difficulty: GameDifficulty
): GovernmentDeal | undefined => {
  const standings = benchStandings(country)
  const total = chamberSeats(country)
  if (!standings || !total) return undefined

  const everyBench = [...standings.government, ...standings.backing, ...standings.opposition]
  if (everyBench.length < MIN_BENCHES) return undefined

  // The party a citizen would name is the PRIME MINISTER'S, and that is the
  // leader join — not the largest government bench, which is only usually the
  // same thing. Finland's cabinet list omits Orpo's National Coalition Party
  // altogether, so "largest" answered the Finns Party; Indonesia's answered
  // Golkar where the president leads Gerindra. Both were wrong on screen.
  //
  // Falling back to the largest bench keeps a chamber dealable when the leader
  // join finds nothing, which is a gap rather than a contradiction.
  const governing = governingParty(country)
  const leader = standings.government.find(bench => governing && bench.party === governing)
  // No fallback. Where the cabinet list does not contain the leader's own
  // party, the two sources genuinely disagree about who governs — Finland's
  // cabinet omits Orpo's National Coalition Party, so the largest bench is the
  // Finns Party, and Indonesia's answered Golkar where the president leads
  // Gerindra. Dealing the largest bench there teaches a falsehood, and a
  // chamber we skip is only a smaller pool.
  if (!leader?.party?.logo) return undefined

  // Impostors come from the same chamber and must be tellable apart: a bench
  // with no logo cannot stand beside one that has it without giving the answer
  // away by looking different. A chamber that cannot fill the row is not dealt
  // at all — a short row is a different, easier question than the one the
  // difficulty asked for.
  // Ask for the difficulty's count, take what the chamber can fill, floor at
  // MIN_PARTY_OPTIONS. A hard cap would cost a third of the pool — chambers
  // able to fill the row run 13/12/10/7 at 3/4/5/6 options — so the difficulty
  // raises the CEILING and the chamber decides. The Netherlands and Denmark
  // deal six; Italy deals four; nothing drops out of the pool for it.
  const rivals = everyBench.filter(bench => bench !== leader && bench.party?.logo)
  if (rivals.length < MIN_PARTY_OPTIONS - 1) return undefined
  const wanted = Math.min(PARTY_OPTIONS[difficulty] - 1, rivals.length)
  const options = shuffleArray([leader, ...sampleMany(rivals, wanted)]).map(asOption)

  const governmentSeats = standings.government.reduce((sum, bench) => sum + bench.seats, 0)
  const withBackers =
    governmentSeats + standings.backing.reduce((sum, bench) => sum + bench.seats, 0)

  const standingOf = (bench: Bench): GovernmentBench['standing'] =>
    standings.government.includes(bench)
      ? 'government'
      : standings.backing.includes(bench)
        ? 'backing'
        : 'opposition'

  // Beat 3 sorts the largest benches, minus the one beat 1 already named.
  const sortable = everyBench
    .filter(bench => bench !== leader)
    .sort((a, b) => b.seats - a.seats)
    .slice(0, SORTED_BENCHES[difficulty])
  if (sortable.length < 2) return undefined

  return {
    country,
    ...(chamberName(country) ? { chamber: chamberName(country) } : {}),
    totalSeats: total,
    options,
    governingParty: leader.name,
    blocks: seatBlocks(leader.seats, total, SEAT_BLOCKS[difficulty]),
    governingSeats: leader.seats,
    benches: everyBench.map(bench => ({
      name: bench.name,
      seats: bench.seats,
      share: bench.share,
      ...(bench.party?.colors?.[0] ? { color: `#${bench.party.colors[0]}` } : {}),
      ...(bench.party?.logo ? { logo: bench.party.logo } : {}),
      standing: standingOf(bench),
    })),
    sorted: sortable.map(bench => bench.name),
    // The teaching point: a government can hold power without holding half the
    // seats. Requiring backers to exist got this wrong for Denmark and Spain,
    // which govern in a minority with no formal supply deal at all — the seats
    // are what decide it, and the backers are a separate fact beside it.
    minority: governmentSeats * 2 <= total,
    ...(withBackers > governmentSeats ? { backedSeats: withBackers } : {}),
  }
}

/**
 * Chambers this round can deal, at the hardest difficulty they might be asked
 * for. The pool asks the dealer rather than re-deriving its rules, so a country
 * that clears `chambersWithGovernment` but loses beat 1 to a missing logo is
 * absent from both.
 */
export const governmentPool = (
  rules: GameRules,
  difficulty: GameDifficulty = 'hard'
): ISOCountryCode[] => {
  const playable = new Set(playableCountries(rules))
  return chambersWithGovernment().filter(
    isoCode => playable.has(isoCode) && !!buildDeal(isoCode, difficulty)
  )
}

export const dealGovernment = (
  rules: GameRules,
  difficulty: GameDifficulty,
  isoCode?: ISOCountryCode
): GovernmentDeal | undefined => {
  const country = isoCode ?? sample(governmentPool(rules, difficulty))
  return country ? buildDeal(country, difficulty) : undefined
}

/** What a player answered, per beat. Absent means they never answered. */
export interface GovernmentAnswer {
  party?: string
  seats?: number
  /** Bench name → the side the player filed it under. */
  sides?: Record<string, BenchSide>
}

export type BenchSide = 'government' | 'opposition'

/** Seats needed to carry the house. */
export const majorityOf = (totalSeats: number) => Math.floor(totalSeats / 2) + 1

/**
 * The seats a drawing of the house is a fraction OF. A dozen chambers list more
 * members than they declare seats, and against the declared total their benches
 * draw past the end; a majority is still counted on the declared total.
 */
export const houseScale = (
  totalSeats: number,
  benches: readonly { seats?: number | undefined }[]
): number =>
  Math.max(
    totalSeats,
    benches.reduce((sum, bench) => sum + (bench.seats ?? 0), 0)
  )

/** "Includes MK 58, EFF 39" — the parties a bench is made of, as detail. */
export const membersLine = (members: readonly PartyMember[] | undefined): string | undefined =>
  members?.length
    ? `Includes ${members.map(({ name, seats }) => `${name} ${formatNumber(seats)}`).join(', ')}`
    : undefined

export interface CoalitionMember {
  name: string
  seats: number
  /** The parties inside the bench, whose seats are already in `seats`. */
  members?: PartyMember[]
  standing: 'government' | 'backing'
  spectrum?: Spectrum
  ideology?: string
}

export interface CoalitionSummary {
  /** The governing party first, then its partners largest first. */
  members: CoalitionMember[]
  /** Confidence and supply: outside the cabinet, inside the count. */
  backers: CoalitionMember[]
  seats: number
  /** The government's seats plus its backers'. */
  backedSeats: number
  majority: number
  /** What a full bar or arc stands for — see `houseScale`. */
  scale: number
  /** `majority` carries the house on its own seats, `backed` only with its backers, `minority` with neither. */
  kind: 'majority' | 'backed' | 'minority'
  /** Leftmost and rightmost band among the members the roster places. */
  span?: [Spectrum, Spectrum]
}

const PARTY_COUNTS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight']

/** "single-party government", "three-party coalition". */
export const coalitionName = (summary: Pick<CoalitionSummary, 'members'>) => {
  const count = summary.members.length
  return count <= 1
    ? 'single-party government'
    : `${PARTY_COUNTS[count - 2] ?? count}-party coalition`
}

/** Who governs, as the reveal reads it: the cabinet, its props, and how far either is from carrying the house. */
export const coalitionSummary = (
  country: ISOCountryCode,
  totalSeats: number,
  governing: string,
  benches: readonly { name: string; seats: number; standing: GovernmentBench['standing'] }[]
): CoalitionSummary => {
  const roster = partiesOf(country)
  const member = (bench: (typeof benches)[number]): CoalitionMember => {
    const party = roster.find(entry => entry.name === bench.name)
    const spectrum = party && partySpectrum(party)
    const ideology = partyIdeology(party)
    const inside = benchMembers(party)
    return {
      name: bench.name,
      seats: bench.seats,
      standing: bench.standing === 'backing' ? 'backing' : 'government',
      ...(spectrum ? { spectrum } : {}),
      ...(ideology ? { ideology } : {}),
      ...(inside.length ? { members: inside } : {}),
    }
  }
  const largestFirst = (a: CoalitionMember, b: CoalitionMember) =>
    Number(b.name === governing) - Number(a.name === governing) || b.seats - a.seats
  const members = benches
    .filter(bench => bench.standing === 'government')
    .map(member)
    .sort(largestFirst)
  const backers = benches
    .filter(bench => bench.standing === 'backing')
    .map(member)
    .sort(largestFirst)

  const seats = members.reduce((sum, entry) => sum + entry.seats, 0)
  const backedSeats = seats + backers.reduce((sum, entry) => sum + entry.seats, 0)
  const majority = majorityOf(totalSeats)
  const ranks = members
    .flatMap(entry => (entry.spectrum ? [SPECTRUM_BANDS.indexOf(entry.spectrum)] : []))
    .sort((a, b) => a - b)

  return {
    members,
    backers,
    seats,
    backedSeats,
    majority,
    scale: houseScale(totalSeats, benches),
    kind: seats >= majority ? 'majority' : backedSeats >= majority ? 'backed' : 'minority',
    ...(ranks.length
      ? { span: [SPECTRUM_BANDS[ranks[0]!]!, SPECTRUM_BANDS[ranks[ranks.length - 1]!]!] }
      : {}),
  }
}

/**
 * Where beat 3 grades each sorted bench. Backers file WITH the government:
 * they keep it in power, and the beat asks who is with it, not who holds
 * ministries.
 */
export const sortedSides = (deal: GovernmentDeal): Record<string, BenchSide> =>
  Object.fromEntries(
    deal.sorted.flatMap(name => {
      const standing = deal.benches.find(bench => bench.name === name)?.standing
      if (!standing) return []
      return [[name, standing === 'opposition' ? 'opposition' : 'government'] as const]
    })
  )

/**
 * One beat's score. Beats 1 and 2 are all-or-nothing — there is no partial
 * credit for naming the wrong government — while beat 3 pays per bench, since
 * sorting four benches is four judgements rather than one.
 *
 * Backers are graded as GOVERNMENT here: they keep it in power, and the beat
 * asks who is with the government rather than who holds ministries. The
 * distinction is the reveal's lesson, not a trap in the scoring.
 */
export const scoreBeat = (
  beat: GovernmentBeat,
  deal: GovernmentDeal,
  answer: GovernmentAnswer
): number => {
  const points = BEAT_POINTS[beat]
  if (beat === 'party') return answer.party === deal.governingParty ? points : 0
  if (beat === 'seats') return answer.seats === deal.governingSeats ? points : 0

  const filed = answer.sides ?? {}
  if (!deal.sorted.length) return 0
  const truth = sortedSides(deal)
  const correct = deal.sorted.filter(name => truth[name] && filed[name] === truth[name]).length
  return clampScore(Math.round((correct / deal.sorted.length) * points), points)
}

/** The whole round, summed — what the server settles on. */
export const scoreGovernment = (deal: GovernmentDeal, answer: GovernmentAnswer): number =>
  GOVERNMENT_BEATS.reduce((total, beat) => total + scoreBeat(beat, deal, answer), 0)
