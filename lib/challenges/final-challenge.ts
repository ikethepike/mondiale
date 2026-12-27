import { BORDERS } from '~~/data/borders.gen'
import { CITY_LIGHTS } from '~~/data/cities.gen'
import { COMMODITY_EXPORTERS } from '~~/data/commodity-exporters.gen'
import { CHANGES } from '~~/data/changes.gen'
import { COUNTRIES } from '~~/data/countries.gen'
import { EVENTS } from '~~/data/events.gen'
import { ISOCountryCodes } from '~~/data/iso-codes.gen'
import { TREATIES } from '~~/data/treaties.gen'
import { buildLineup, MIN_LINEUP_BOUND } from '~~/lib/odd-one-out'
import { TREATY_META, treatyMeta, type TreatyId } from '~~/types/treaty.type'
import type { CommodityExporterRow } from '~~/generators/vendors/cepii/create-commodity-exporters'
import type { EventEntry } from '~~/generators/create-events-file'
import {
  acceptsSpeaker,
  boardSpeakers,
  isHeadlineLanguage,
  speaksLanguage,
  worldSpeakers,
} from '~~/lib/language-rounds'
import { MAP_PATHS, type MapCode } from '~~/data/map.gen'
import { pickSunsetWindow } from '~~/lib/sunset-window'
import { SUNSET_TUNING, sunsetQuota, sunsetSeconds } from '~~/lib/sunset-pace'
import { finalLightInTime } from '~~/lib/final-timing'
import type {
  BirthOrderChallenge,
  BoundaryChallenge,
  ChangeChallenge,
  CityNocturneChallenge,
  DiasporaChallenge,
  EndonymChallenge,
  GatecrashersChallenge,
  FinalChallenge,
  FinalChallengeAnswer,
  FinalChallengeItem,
  LanguageChallenge,
  MadeChallenge,
  MaxChallenge,
  TreatyChallenge,
  MinChallenge,
  MinMaxAccessorKeys,
  RegionChallenge,
  ScalesAccessorKey,
  ScalesChallenge,
  SunsetBlitzChallenge,
  YearbookChallenge,
} from '~~/types/challenges/final-challenge.type'
import { GAUNTLET_LENGTH } from '~~/types/challenges/final-challenge.type'
import type { Game, GameDifficulty } from '~~/types/game.types'
import {
  type Amount,
  type ISOCountryCode,
  isValidISOCode,
  type Region,
  worldRegions,
} from '~~/types/geography.types'
import type { CountryColorGrouping } from '~~/types/map.type'
import { ORGANIZATION_FACTS } from '~~/types/organization.type'
import type { SeatCursor } from '~~/types/seat.types'
import { countsAsBirthPick, pickBirthOrder, replayBirthOrder } from '../birth-order'
import {
  canDealGatecrashers,
  countsAtDoor,
  gatecrashers,
  pickGatecrashers,
  replayDoor,
} from '../gatecrashers'
import { sample, sampleMany, shuffleArray, weightedPick } from '../arrays'
import {
  countryEndonym,
  isLargeCountry,
  mentionsCountry,
  normalizeCountryName,
  pickSizedCountry,
} from '../country'
import {
  corridorMargin,
  corridorsFromOrigin,
  DIASPORA_MIN_MARGIN,
  DIASPORA_MIN_STOCK,
} from '../migration'
import { isNeighbour } from '../traversal'
import { clamp } from '../number'
import { editDistance } from '../strings'
import {
  boundaryDeviation,
  largestRing,
  type OutlinePoint,
  polylineLength,
  sharedBoundary,
  unsharedRuns,
} from '../outline'
import { getValueByAccessorID } from '../values'
import { playableCountries } from '../game-rules'
import { isWorldBoard } from '../board-regions'
import { boardLabel } from '../variant'

type FinalChallengeType = FinalChallengeItem['_type']

/** Extra misses a run can absorb before the knockout. */
export const GAUNTLET_LIVES: { [difficulty in GameDifficulty]: number } = {
  easy: 2,
  normal: 2,
  hard: 2,
}

// "Which region is X in?" answers itself on a continental board, and the
// heavier modes stay out of easy runs.
export const eligibleFinalTypes = (game: Game, pool: ISOCountryCode[]): FinalChallengeType[] => {
  const types: FinalChallengeType[] = [
    'language-challenge',
    'min-challenge',
    'max-challenge',
    'birth-order-challenge',
    'made-challenge',
    // Easy-friendly since the quota scales with difficulty (1/2/3 cities)
    'city-nocturne-challenge',
    // Easy-friendly since both levers scale: the pair pick and the tolerance
    'boundary-challenge',
    // Easy-friendly: transparent-only deck and a quota of 2
    'endonym-challenge',
    // Easy-friendly: the neighbour-answer deck leads, and a quota of 2
    'diaspora-challenge',
    // Easy-friendly via two-headline years and the widest tolerance
    'yearbook-challenge',
    // Easy-friendly: the frames wear their years and neighbours are accepted
    'change-challenge',
  ]
  if (isWorldBoard(game.regions)) types.push('region-challenge')
  if (game.difficulty !== 'easy') {
    if (canDealGatecrashers(pool)) types.push('gatecrashers-challenge')
    if (eligibleTreaties(pool).length) types.push('treaty-challenge')
    types.push('scales-challenge', 'sunset-blitz-challenge')
  }
  return types
}

type FinalDealer = (
  pool: ISOCountryCode[],
  difficulty: GameDifficulty
) => FinalChallengeItem | undefined

const FINAL_DEALERS: Record<FinalChallengeType, FinalDealer> = {
  'region-challenge': pool => getRegionChallenge(pool),
  'language-challenge': pool => getLanguageChallenge(pool),
  'min-challenge': (pool, difficulty) => getExtremeChallenge('min-challenge', pool, difficulty),
  'max-challenge': (pool, difficulty) => getExtremeChallenge('max-challenge', pool, difficulty),
  'gatecrashers-challenge': (pool, difficulty) => pickGatecrashers(pool, difficulty),
  'treaty-challenge': pool => getTreatyChallenge(pool),
  'scales-challenge': pool => getScalesChallenge(pool),
  'sunset-blitz-challenge': (pool, difficulty) => getSunsetBlitzChallenge(pool, difficulty),
  'birth-order-challenge': (pool, difficulty) => pickBirthOrder(pool, difficulty),
  'made-challenge': pool => getMadeChallenge(pool),
  'city-nocturne-challenge': (pool, difficulty) => getCityNocturneChallenge(pool, difficulty),
  'boundary-challenge': (pool, difficulty) => getBoundaryChallenge(pool, difficulty),
  'endonym-challenge': (pool, difficulty) => getEndonymChallenge(pool, difficulty),
  'diaspora-challenge': (pool, difficulty) => getDiasporaChallenge(pool, difficulty),
  'yearbook-challenge': (_pool, difficulty) => getYearbookChallenge(difficulty),
  'change-challenge': (pool, difficulty) => getChangeChallenge(pool, difficulty),
}

/**
 * Undefined means the board can't support the type and the draw moves on. A
 * THROW is a code or data fault: logged with the type and skipped like a miss,
 * because an escaped throw here aborts the seat's walk onto the final tile.
 */
export const dealFinalChallenge = (
  type: FinalChallengeType,
  game: Game,
  pool: ISOCountryCode[] = playableCountries(game)
): FinalChallengeItem | undefined => {
  try {
    return FINAL_DEALERS[type](pool, game.difficulty)
  } catch (error) {
    console.error(`Final dealer '${type}' crashed for ${game.id} — skipping it`, error)
    return undefined
  }
}

export const getFinalChallenges = ({ game }: { game: Game }): FinalChallenge => {
  const pool = playableCountries(game)
  const count = GAUNTLET_LENGTH[game.difficulty]

  const drawn: FinalChallengeItem[] = []
  for (const type of shuffleArray(eligibleFinalTypes(game, pool))) {
    if (drawn.length >= count) break
    const item = dealFinalChallenge(type, game, pool)
    if (item) drawn.push(item)
  }
  if (!drawn.length) throw new ReferenceError('Unable to deal any final challenge')

  // The sunset finale anchors last; the rest keep their shuffled order
  const challenges = [
    ...drawn.filter(item => item._type !== 'sunset-blitz-challenge'),
    ...drawn.filter(item => item._type === 'sunset-blitz-challenge'),
  ]

  return {
    _type: 'final-challenge',
    difficulty: game.difficulty,
    challenges,
    lives: GAUNTLET_LIVES[game.difficulty],
    totalCount: challenges.length,
    answeredCorrect: 0,
  }
}

/**
 * A fresh question for the earned finale: missing the last question with a
 * life left redeals instead of ending the run. Avoids the missed type when
 * another is available, so the reveal can't be replayed into the answer.
 */
export const dealReplacementChallenge = ({
  game,
  exclude,
}: {
  game: Game
  exclude: FinalChallengeType[]
}): FinalChallengeItem | undefined => {
  const pool = playableCountries(game)
  const types = shuffleArray(eligibleFinalTypes(game, pool))
  for (const type of [
    ...types.filter(t => !exclude.includes(t)),
    ...types.filter(t => exclude.includes(t)),
  ]) {
    const item = dealFinalChallenge(type, game, pool)
    if (item) return item
  }
  return undefined
}

const getRegionChallenge = (pool: ISOCountryCode[]): RegionChallenge | undefined => {
  const country = pickSizedCountry(pool, 'large')
  return country ? { _type: 'region-challenge', country } : undefined
}

const getLanguageChallenge = (pool: ISOCountryCode[]): LanguageChallenge | undefined => {
  // One entry per speaker on the board, so a language comes up as often as
  // the board speaks it.
  const speakers = boardSpeakers(pool)
  const language = sample(
    [...speakers].flatMap(([language, countries]) =>
      isHeadlineLanguage(language, worldSpeakers().get(language) ?? [])
        ? countries.map(() => language)
        : []
    )
  )
  if (!language) return undefined

  return {
    _type: 'language-challenge',
    language,
  }
}

const minMaxAccessors: MinMaxAccessorKeys[] = [
  'economics.gdpPerCapita',
  'economics.militarySpending',
  'gender.womenInParliament',
  'people.population',
  'humanRights.refugees',
  'health.obesity',
  'government.happiness',
  'government.democracyIndex',
]

/** Rows the min/max scorecard shows from the extreme end of the board. */
export const MINMAX_REVEAL_ROWS = 6

/**
 * Returns a sorted array (max -> min) of a given value key.
 *
 * Exported because the reveal card ranks the same board the dealer ranked —
 * re-deriving it there would let the scorecard disagree with the question.
 */
export const buildSortedRanking = (
  accessorId: MinMaxAccessorKeys | ScalesAccessorKey,
  pool: ISOCountryCode[]
) => {
  const sortedCountries: { amount: Amount<string>; isoCode: ISOCountryCode }[] = []

  for (const isoCode of pool) {
    if (!isValidISOCode(isoCode)) continue
    const amount = getValueByAccessorID(isoCode, accessorId)
    if (!amount) continue

    sortedCountries.push({
      amount,
      isoCode,
    })
  }

  return sortedCountries.sort((a, b) => b.amount.amount - a.amount.amount)
}

const getSortedRanking = (pool: ISOCountryCode[]) => {
  // Source data drifts between regenerations and some accessors end up
  // empty — dealing one of those would crash the final challenge mid-game
  for (const candidate of shuffleArray([...minMaxAccessors])) {
    const sortedcountries = buildSortedRanking(candidate, pool)
    if (sortedcountries.length >= 6) return { accessorId: candidate, sortedcountries }
  }
  return undefined
}

export const PODIUM_SIZE = 6

/** Share of the ranking the podium's rivals are spread over: easy spaces them
 *  out, normal takes the closest five, hard has no podium. */
const PODIUM_REACH: { [difficulty in GameDifficulty]?: number } = { easy: 1 / 3, normal: 0 }

const dealPodium = (
  [extreme, ...rest]: ReturnType<typeof buildSortedRanking>,
  difficulty: GameDifficulty
): ISOCountryCode[] | undefined => {
  const share = PODIUM_REACH[difficulty]
  if (share === undefined) return undefined
  // A country tied with the extreme is also a right answer.
  const rivals = rest.filter(entry => entry.amount.amount !== extreme.amount.amount)
  const places = PODIUM_SIZE - 1
  if (rivals.length < places) return undefined
  const reach = Math.max(places, Math.floor(rivals.length * share))
  const picked = Array.from(
    { length: places },
    (_, place) => rivals[Math.floor(((place + 1) * reach) / places) - 1]
  )
  return shuffleArray([extreme, ...picked].map(entry => entry.isoCode))
}

const getExtremeChallenge = (
  _type: (MinChallenge | MaxChallenge)['_type'],
  pool: ISOCountryCode[],
  difficulty: GameDifficulty
): MinChallenge | MaxChallenge | undefined => {
  const ranking = getSortedRanking(pool)
  if (!ranking) return undefined
  const { accessorId, sortedcountries } = ranking
  const extremeFirst = _type === 'max-challenge' ? sortedcountries : [...sortedcountries].reverse()
  const lineup = dealPodium(extremeFirst, difficulty)
  return { _type, accessorId, country: extremeFirst[0].isoCode, ...(lineup ? { lineup } : {}) }
}

const isBoundBy = (isoCode: ISOCountryCode, treaty: TreatyId) =>
  TREATIES[treaty]?.[isoCode]?.standing === 'party'

/**
 * Enough bound countries to fill a lineup, and at least one holdout to find.
 *
 * Unlike the organizations, this does NOT require a large unbound pool. The
 * lineup is capped and the map tap is gated to it, so the answer hides among
 * the countries actually shown — the size of the rest of the world is
 * irrelevant. Requiring four holdouts would rule out the sharpest questions in
 * the deck: the Convention on the Rights of the Child has exactly one country
 * outside it, which is the whole reason it is worth asking.
 */
const eligibleTreaties = (pool: ISOCountryCode[]): TreatyId[] =>
  TREATY_META.filter(meta => {
    const bound = pool.filter(isoCode => isBoundBy(isoCode, meta.id)).length
    return bound >= MIN_LINEUP_BOUND && pool.length - bound >= 1
  }).map(meta => meta.id)

const getTreatyChallenge = (pool: ISOCountryCode[]): TreatyChallenge | undefined => {
  const treaty = sample(eligibleTreaties(pool))
  if (!treaty) return undefined

  const unbound = pool.filter(isoCode => !isBoundBy(isoCode, treaty))
  // A country that signed and stalled, or ratified and walked out, made a
  // choice — that is the question worth asking. One that simply never turned
  // up is a weaker answer, so it only gets drawn when nothing pointed is on
  // the board. Without this the interesting holdouts are a rounding error
  // against ~160 never-joined countries.
  const pointed = unbound.filter(isoCode => TREATIES[treaty]?.[isoCode])
  const holdout = sample(pointed.length ? pointed : unbound)
  if (!holdout) return undefined

  const standing = TREATIES[treaty]?.[holdout]?.standing
  return {
    _type: 'treaty-challenge',
    treaty,
    holdout,
    standing: standing && standing !== 'party' ? standing : 'absent',
    lineup: buildLineup(
      holdout,
      pool.filter(isoCode => isBoundBy(isoCode, treaty))
    ),
  }
}

const scalesAccessors: ScalesAccessorKey[] = ['people.population', 'economics.gdpTotal']
const SCALES_MAX_PICKS = 3
const SCALES_TOLERANCE = 0.2

/** Any combination of ≤maxPicks values landing inside the balance band? */
const hasBalancedCombination = (
  values: number[],
  target: number,
  tolerance: number,
  maxPicks: number
): boolean => {
  const lower = target * (1 - tolerance)
  const upper = target * (1 + tolerance)
  const usable = values.filter(value => value <= upper)

  if (usable.some(value => value >= lower)) return true
  for (let i = 0; i < usable.length && maxPicks >= 2; i++) {
    for (let j = i + 1; j < usable.length; j++) {
      const pair = usable[i] + usable[j]
      if (pair >= lower && pair <= upper) return true
      if (pair > upper || maxPicks < 3) continue
      for (let k = j + 1; k < usable.length; k++) {
        const triple = pair + usable[k]
        if (triple >= lower && triple <= upper) return true
      }
    }
  }
  return false
}

const getScalesChallenge = (pool: ISOCountryCode[]): ScalesChallenge | undefined => {
  for (const accessorId of shuffleArray([...scalesAccessors])) {
    const ranking = buildSortedRanking(accessorId, pool)
    if (ranking.length < 8) continue

    // A heavyweight target keeps the numbers big enough that picks matter;
    // dealt only when a balanced combination actually exists
    const heavyweights = ranking.slice(0, Math.max(3, Math.floor(ranking.length / 4)))
    for (const target of shuffleArray([...heavyweights])) {
      const others = ranking
        .filter(entry => entry.isoCode !== target.isoCode)
        .map(entry => entry.amount.amount)
      if (!hasBalancedCombination(others, target.amount.amount, SCALES_TOLERANCE, SCALES_MAX_PICKS))
        continue

      return {
        _type: 'scales-challenge',
        accessorId,
        target: target.isoCode,
        maxPicks: SCALES_MAX_PICKS,
        tolerance: SCALES_TOLERANCE,
      }
    }
  }
  return undefined
}

/** Commodities familiar enough to quiz on. The Factbook's full vocabulary runs
 *  to HS-code obscurities ("reaction and catalytic products", "orthopedic
 *  appliances") that test parsing, not geography — the dealer draws from this
 *  set only. Reveals and stat lines still show every country's real list. */
export const MADE_COMMODITIES = new Set([
  'aircraft',
  'aluminum',
  'bananas',
  'beef',
  'beer',
  'cars',
  'cloves',
  'coal',
  'cobalt',
  'cocoa beans',
  'coconuts/brazil nuts/cashews',
  'coffee',
  'computers',
  'copper ore',
  'corn',
  'cotton',
  'crude petroleum',
  'cut flowers',
  'diamonds',
  'electricity',
  'fish',
  'footwear',
  'garments',
  'gold',
  'integrated circuits',
  'iron ore',
  'jewelry',
  'liquor',
  'natural gas',
  'nickel',
  'olive oil',
  'packaged medicine',
  'palm oil',
  'perfumes',
  'platinum',
  'raw sugar',
  'refined copper',
  'refined petroleum',
  'rice',
  'rubber',
  'shellfish',
  'ships',
  'soybeans',
  'steel',
  'tea',
  'tobacco',
  'tropical fruits',
  'uranium and thorium ore',
  'vaccines',
  'vanilla',
  'watches',
  'wheat',
  'wine',
  'wood',
  'wool',
])

/** The dealt commodity needs enough right answers on the board to be fair,
 *  but few enough that clicking blind stays a gamble: at most a fifth of the
 *  board, with a floor that keeps small regional boards dealable. */
export const MADE_MIN_POOL = 2
export const MADE_MAX_POOL_SHARE = 0.2
export const MADE_MAX_POOL_FLOOR = 8
/** How much of the stored top-15 the reveal's bar chart shows. */
export const MADE_REVEAL_ROWS = 8

/** The world's top exporters of the commodity by trade value (CEPII BACI). */
export const madeTopExporters = (commodity: string): CommodityExporterRow[] =>
  COMMODITY_EXPORTERS[commodity]?.top ?? []

/**
 * Every country a made-challenge accepts: the global top exporters ∪ countries
 * with the commodity in their OWN top-5 list. Both readings of "a top exporter
 * of tobacco" are legitimate geography — Brazil ships the most leaf, while
 * tobacco is Malawi's economic lifeline without cracking any world ranking.
 */
export const madeAcceptedCountries = (commodity: string): Set<ISOCountryCode> =>
  new Set([
    ...madeTopExporters(commodity).map(row => row.isoCode),
    ...Object.values(COUNTRIES)
      .filter(country => (country.economics.exports ?? []).includes(commodity))
      .map(country => country.isoCode),
  ])

const getMadeChallenge = (pool: ISOCountryCode[]): MadeChallenge | undefined => {
  const board = new Set(pool)
  const maxOnBoard = Math.max(MADE_MAX_POOL_FLOOR, Math.ceil(pool.length * MADE_MAX_POOL_SHARE))
  const commodity = shuffleArray(
    [...MADE_COMMODITIES].filter(item => {
      if (!COMMODITY_EXPORTERS[item]) return false
      const onBoard = [...madeAcceptedCountries(item)].filter(isoCode => board.has(isoCode))
      return onBoard.length >= MADE_MIN_POOL && onBoard.length <= maxOnBoard
    })
  ).shift()
  return commodity ? { _type: 'made-challenge', commodity } : undefined
}

const NOCTURNE_CITY_COUNT = 10
const NOCTURNE_MIN_CITIES = 6
const NOCTURNE_SECONDS = 60
const NOCTURNE_QUOTA: { [difficulty in GameDifficulty]: number } = {
  easy: 1,
  normal: 2,
  hard: 3,
}

const getCityNocturneChallenge = (
  pool: ISOCountryCode[],
  difficulty: GameDifficulty
): CityNocturneChallenge | undefined => {
  for (const country of shuffleArray([...pool])) {
    const cities = CITY_LIGHTS[country]
    if (!cities || cities.length < NOCTURNE_MIN_CITIES) continue
    const cityCount = Math.min(NOCTURNE_CITY_COUNT, cities.length)
    return {
      _type: 'city-nocturne-challenge',
      country,
      cityCount,
      quota: Math.min(NOCTURNE_QUOTA[difficulty], cityCount),
      durationSeconds: NOCTURNE_SECONDS,
    }
  }
  return undefined
}

const ENDONYM_DECK_SIZE = 5
const ENDONYM_QUOTA: { [difficulty in GameDifficulty]: number } = {
  easy: 2,
  normal: 3,
  hard: 4,
}
/** Edit-distance share of the longer normalized name at or under which an
 *  endonym reads as its exonym ("Polska", "Danmark") — the easy deck. */
export const ENDONYM_TRANSPARENT_MAX_RATIO = 0.5

/** Is the country's own name guessable from its English one? */
export const isTransparentEndonym = (isoCode: ISOCountryCode): boolean => {
  const endonym = countryEndonym(isoCode)
  if (!endonym) return false
  const local = normalizeCountryName(endonym)
  const english = normalizeCountryName(COUNTRIES[isoCode].name.english)
  const ratio = editDistance(local, english) / Math.max(local.length, english.length)
  return ratio <= ENDONYM_TRANSPARENT_MAX_RATIO
}

const getEndonymChallenge = (
  pool: ISOCountryCode[],
  difficulty: GameDifficulty
): EndonymChallenge | undefined => {
  const quota = ENDONYM_QUOTA[difficulty]
  const withEndonym = pool.filter(isoCode => countryEndonym(isoCode))
  const transparent = withEndonym.filter(isTransparentEndonym)
  const opaque = withEndonym.filter(isoCode => !isTransparentEndonym(isoCode))
  const ranked =
    difficulty === 'easy'
      ? shuffleArray(transparent) // transparent-only: every name stays guessable
      : difficulty === 'hard'
        ? [...shuffleArray(opaque), ...shuffleArray(transparent)] // opaque-first, backfill
        : shuffleArray([...withEndonym])
  // Slice picks the deck's composition; the reshuffle restores play order
  const countries = shuffleArray(ranked.slice(0, ENDONYM_DECK_SIZE))
  // The deck must leave at least one absorbable miss, or it's all-or-nothing
  if (countries.length <= quota) return undefined
  return { _type: 'endonym-challenge', countries, quota }
}

export const YEARBOOK_TUNING: {
  [difficulty in GameDifficulty]: {
    /** Headlines on the page — doubles as the year-density floor. */
    headlineCount: number
    /** |guess − year| the verdict still accepts. */
    tolerance: number
    /** Drip cadence, timeline register: slower than stat-detective's 8s —
     *  a headline needs reading, and the dial needs travelling. */
    secondsPerHeadline: number
  }
} = {
  easy: { headlineCount: 2, tolerance: 3, secondsPerHeadline: 20 },
  normal: { headlineCount: 3, tolerance: 2, secondsPerHeadline: 16 },
  hard: { headlineCount: 4, tolerance: 1, secondsPerHeadline: 14 },
}

/** Digit runs this close to the event's year read as the answer. Wider than
 *  the widest tolerance so "a year later, in 1990" can't date a 1989 page. */
export const YEARBOOK_LEAK_WINDOW = 5

/** Era weighting treats a century as holding at least this many candidate
 *  years, so sparse eras stay dealable without minting fixed headliners. */
export const CENTURY_DENSITY_FLOOR = 3

/**
 * Year-leak filter: does any digit run in `text` land within the window of the
 * answer year? The SLUG is always one of the strings passed in — it travels the
 * wire as the round's key and names the card image
 * (`treaty-of-manila-1946.webp` would date the page from devtools alone).
 * BCE years compare against their absolute value ("490 BCE" leaks −490).
 */
export const leaksYear = (year: number, ...text: string[]): boolean => {
  const answer = Math.abs(year)
  const tokens = text.join(' ').match(/\d{2,4}/g) ?? []
  return tokens.some(token => Math.abs(Number(token) - answer) <= YEARBOOK_LEAK_WINDOW)
}

export const yearbookLeaksYear = (slug: string, event: EventEntry): boolean =>
  leaksYear(event.year, slug, event.name, event.description)

/**
 * The page's year, resolved from the dealt headlines — the reveal and the
 * verdict share this selector, and the snapshot never carries a redundant
 * (and spoilable) `year` field.
 */
export const yearbookYear = (challenge: YearbookChallenge): number | undefined =>
  EVENTS[challenge.headlines[0]]?.year

/** Leak-filtered events bucketed by year — the dealer and the dial share it. */
const yearbookYearPools = (): Map<number, string[]> => {
  const byYear = new Map<number, string[]>()
  for (const [slug, event] of Object.entries(EVENTS)) {
    if (yearbookLeaksYear(slug, event)) continue
    byYear.set(event.year, [...(byYear.get(event.year) ?? []), slug])
  }
  return byYear
}

/**
 * The dial's travel: the span of years that can actually fill a front page,
 * rounded out to decades. Deep-time singletons never deal, so they must not
 * stretch a ±few-years dial across ten millennia.
 */
export const YEARBOOK_DIAL_BOUNDS = (() => {
  const floor = Math.min(...Object.values(YEARBOOK_TUNING).map(tuning => tuning.headlineCount))
  let min = Infinity
  let max = -Infinity
  for (const [year, slugs] of yearbookYearPools()) {
    if (slugs.length < floor) continue
    min = Math.min(min, year)
    max = Math.max(max, year)
  }
  // A pool too small to deal any page (test fixtures) falls back to the library's span
  if (min > max) {
    for (const event of Object.values(EVENTS)) {
      min = Math.min(min, event.year)
      max = Math.max(max, event.year)
    }
  }
  return { min: Math.floor(min / 10) * 10, max: Math.ceil(max / 10) * 10 }
})()

/** Where the year dial rests: in reach of the crowded modern pages, naming none. */
export const YEARBOOK_DIAL_START = clamp(1900, YEARBOOK_DIAL_BOUNDS.min, YEARBOOK_DIAL_BOUNDS.max)

const getYearbookChallenge = (difficulty: GameDifficulty): YearbookChallenge | undefined => {
  const { headlineCount, tolerance, secondsPerHeadline } = YEARBOOK_TUNING[difficulty]

  const byYear = yearbookYearPools()
  // Density guard: only years that can fill the whole front page deal
  const candidates = [...byYear.entries()].filter(([, slugs]) => slugs.length >= headlineCount)

  // Era weighting: a year's chance is inversely proportional to how crowded
  // its century is, so the deck isn't wall-to-wall 20th century. Thin centuries
  // are floored at a phantom density — a century holding a single candidate
  // year must not crown that year a fixed share of every deal.
  const perCentury = new Map<number, number>()
  for (const [year] of candidates) {
    const century = Math.floor(year / 100)
    perCentury.set(century, (perCentury.get(century) ?? 0) + 1)
  }
  const picked = weightedPick(
    candidates.map(
      entry =>
        [
          entry,
          1 / Math.max(perCentury.get(Math.floor(entry[0] / 100))!, CENTURY_DENSITY_FLOOR),
        ] as const
    )
  )
  if (!picked) return undefined

  return {
    _type: 'yearbook-challenge',
    // sampleMany shuffles as it picks — the famous anchor isn't always first
    headlines: sampleMany(picked[1], headlineCount),
    tolerance,
    secondsPerHeadline,
  }
}

export const CHANGE_TUNING: {
  [difficulty in GameDifficulty]: {
    /** Seconds one frame holds before the crossfade. */
    crossfadeSeconds: number
    /** Whether the frames wear their years — the strongest hint on offer. */
    showYears: boolean
    /** Absent = tap only; set = the decade dial is part of the answer. */
    decadeTolerance?: number
    /** Easy widens the accept set to each subject's land neighbours: the
     *  imagery rarely shows a border, so a tap on the wrong side of one is a
     *  reading of the picture, not a miss. */
    acceptNeighbours: boolean
  }
} = {
  easy: { crossfadeSeconds: 3, showYears: true, acceptNeighbours: true },
  normal: { crossfadeSeconds: 2.4, showYears: true, acceptNeighbours: false },
  hard: { crossfadeSeconds: 2, showYears: false, decadeTolerance: 10, acceptNeighbours: false },
}

/** Region weighting treats a region as holding at least this many stories, so
 *  a thin region's one story doesn't become a fixed share of every deal. */
export const REGION_DENSITY_FLOOR = 3

/**
 * Where the change is: the countries whose tap the verdict accepts. Resolved
 * from the story, never from the snapshot — dealer, verdict and reveal share
 * this selector so they cannot drift.
 */
export const changeAccepted = (challenge: ChangeChallenge): ISOCountryCode[] => {
  const story = CHANGES[challenge.slug]
  if (!story) return []
  const held = story.countries.filter(isValidISOCode)
  if (!challenge.acceptNeighbours) return held
  return [
    ...new Set([
      ...held,
      ...ISOCountryCodes.filter(iso => held.some(own => isNeighbour(own, iso))),
    ]),
  ]
}

/** The decade the change began — the dial's answer, derived not shipped. */
export const changeDecade = (challenge: ChangeChallenge): number | undefined => {
  const story = CHANGES[challenge.slug]
  return story ? Math.floor(story.startYear / 10) * 10 : undefined
}

/** The rails the decade dial spins between, from the stories themselves. */
export const CHANGE_DIAL_BOUNDS: { min: number; max: number } = (() => {
  const years = Object.values(CHANGES).flatMap(story => [
    story.startYear,
    ...story.frames.map(frame => frame.year),
  ])
  if (!years.length) return { min: 1900, max: 2020 }
  return {
    min: Math.floor(Math.min(...years) / 10) * 10,
    max: Math.ceil(Math.max(...years) / 10) * 10,
  }
})()

/**
 * A story is dealable when its accepted countries are on this board and
 * nothing about it names the answer. The country scrub runs at generate time
 * too; re-running it here keeps a hand-edited data file from shipping a
 * giveaway, and the year scrub only bites where the decade is being asked.
 */
const changeCandidates = (pool: ISOCountryCode[], difficulty: GameDifficulty): string[] => {
  const { decadeTolerance } = CHANGE_TUNING[difficulty]
  return Object.entries(CHANGES)
    .filter(([slug, story]) => {
      if (!story.countries.some(iso => isValidISOCode(iso) && pool.includes(iso))) return false
      if (story.countries.some(iso => isValidISOCode(iso) && mentionsCountry(story.name, iso))) {
        return false
      }
      return (
        decadeTolerance === undefined ||
        !leaksYear(story.startYear, slug, story.name, story.description)
      )
    })
    .map(([slug]) => slug)
}

const getChangeChallenge = (
  pool: ISOCountryCode[],
  difficulty: GameDifficulty
): ChangeChallenge | undefined => {
  const { crossfadeSeconds, showYears, decadeTolerance, acceptNeighbours } =
    CHANGE_TUNING[difficulty]
  const candidates = changeCandidates(pool, difficulty)
  if (!candidates.length) return undefined

  // Region weighting, the yearbook's era trick in space: a story's chance is
  // inversely proportional to how crowded its region is, so a deck curated
  // toward one continent can't also deal from it every time.
  const regionOf = (slug: string) => COUNTRIES[CHANGES[slug].countries[0]]?.region
  const perRegion = new Map<string, number>()
  for (const slug of candidates) {
    const region = regionOf(slug)
    if (region) perRegion.set(region, (perRegion.get(region) ?? 0) + 1)
  }
  const picked = weightedPick(
    candidates.map(
      slug =>
        [
          slug,
          1 / Math.max(perRegion.get(regionOf(slug) ?? '') ?? 1, REGION_DENSITY_FLOOR),
        ] as const
    )
  )
  if (!picked) return undefined

  const story = CHANGES[picked]
  return {
    _type: 'change-challenge',
    slug: picked,
    frames: [story.frames[0].image, story.frames[1].image],
    crossfadeSeconds,
    ...(showYears
      ? { frameYears: [story.frames[0].year, story.frames[1].year] as [number, number] }
      : {}),
    ...(decadeTolerance === undefined ? {} : { decadeTolerance }),
    ...(acceptNeighbours ? { acceptNeighbours } : {}),
  }
}

/** The issue's three beats, plus a fourth on hard: the quota rises there too,
 *  and a deck equal to its quota is all-or-nothing rather than a gauntlet
 *  question — every dealt beat has to leave one miss absorbable. */
const DIASPORA_DECK_SIZE: { [difficulty in GameDifficulty]: number } = {
  easy: 3,
  normal: 3,
  hard: 4,
}
const DIASPORA_QUOTA: { [difficulty in GameDifficulty]: number } = {
  easy: 2,
  normal: 2,
  hard: 3,
}
/** How wide the answer key opens: the leading destination alone on hard, the
 *  top two or three below it. The bar for "where they went" is lower when the
 *  runner-up is a real second home. */
const DIASPORA_ACCEPTED: { [difficulty in GameDifficulty]: number } = {
  easy: 3,
  normal: 2,
  hard: 1,
}
/** Regions whose countries answer far more corridors than any other, so a deck
 *  stacked with them rewards tapping the same rich-world flag every beat. */
const DIASPORA_MAGNET_REGIONS: Region[] = ['europe', 'north-america']

/** Origins whose leading destination is clear enough to be the one answer. */
export const decisiveOrigins = (pool: ISOCountryCode[]): ISOCountryCode[] =>
  pool.filter(isoCode => {
    const corridors = corridorsFromOrigin(isoCode)
    if (!corridors.length) return false
    if (corridors[0].value.amount < DIASPORA_MIN_STOCK) return false
    return corridorMargin(corridors) >= DIASPORA_MIN_MARGIN
  })

/** Is the answer the country next door? The obvious tier — easy's deck. */
export const hasObviousDestination = (isoCode: ISOCountryCode): boolean => {
  const [leading] = corridorsFromOrigin(isoCode)
  return !!leading && isNeighbour(isoCode, leading.isoCode)
}

const isMagnetAnswer = (isoCode: ISOCountryCode): boolean => {
  const [leading] = corridorsFromOrigin(isoCode)
  return !!leading && DIASPORA_MAGNET_REGIONS.includes(COUNTRIES[leading.isoCode].region)
}

/**
 * A deck the player can't beat by tapping one flag every beat: each answer
 * country appears once, and Europe/North America never take more than half
 * the beats.
 *
 * The magnet-capped seats are filled FIRST, from the non-magnet candidates
 * only. Walking the ranked list in one pass instead would spend the cap on
 * whichever magnets happened to rank highest and then starve — on hard, where
 * the surprising tier leads and 43 of its 60 origins answer to Europe or North
 * America, that produced a deck that could never fill.
 */
const representativeDeck = (ranked: ISOCountryCode[], size: number): ISOCountryCode[] => {
  const magnetSeats = Math.floor(size / 2)
  const deck: ISOCountryCode[] = []
  const answered = new Set<ISOCountryCode>()

  const take = (candidates: ISOCountryCode[], limit: number) => {
    let taken = 0
    for (const isoCode of candidates) {
      if (deck.length >= size || taken >= limit) break
      const [leading] = corridorsFromOrigin(isoCode)
      if (!leading || answered.has(leading.isoCode)) continue
      answered.add(leading.isoCode)
      deck.push(isoCode)
      taken++
    }
  }

  take(
    ranked.filter(isoCode => !isMagnetAnswer(isoCode)),
    size
  )
  take(ranked.filter(isMagnetAnswer), magnetSeats)
  return deck
}

const getDiasporaChallenge = (
  pool: ISOCountryCode[],
  difficulty: GameDifficulty
): DiasporaChallenge | undefined => {
  const quota = DIASPORA_QUOTA[difficulty]
  const decisive = decisiveOrigins(pool)
  const obvious = decisive.filter(hasObviousDestination)
  const surprising = decisive.filter(isoCode => !hasObviousDestination(isoCode))
  const ranked =
    difficulty === 'easy'
      ? [...shuffleArray(obvious), ...shuffleArray(surprising)]
      : difficulty === 'hard'
        ? [...shuffleArray(surprising), ...shuffleArray(obvious)]
        : shuffleArray([...decisive])

  const origins = shuffleArray(representativeDeck(ranked, DIASPORA_DECK_SIZE[difficulty]))
  // The deck must leave at least one absorbable miss, or it's all-or-nothing
  if (origins.length <= quota) return undefined

  return {
    _type: 'diaspora-challenge',
    origins,
    accepted: origins.map(isoCode =>
      corridorsFromOrigin(isoCode)
        .slice(0, DIASPORA_ACCEPTED[difficulty])
        .map(corridor => corridor.isoCode)
    ),
    quota,
  }
}

const getSunsetBlitzChallenge = (
  pool: ISOCountryCode[],
  difficulty: GameDifficulty
): SunsetBlitzChallenge | undefined => {
  const window = pickSunsetWindow(pool, difficulty)
  if (!window) return undefined
  return {
    _type: 'sunset-blitz-challenge',
    frame: window.frame,
    countries: window.countries,
    quotaRatio: SUNSET_TUNING[difficulty].quotaRatio,
    durationSeconds: sunsetSeconds(window.countries.length, difficulty),
  }
}

// --- The Boundary Commission -----------------------------------------------------
// Calibrated on simulated touchpad/phone strokes over real borders (blended
// deviation as a fraction of the pair frame's span — see outline.test.ts):
// careful touchpad lines land 0.010–0.016, honest phone-finger lines
// 0.019–0.031, sloppy-but-right corridors 0.033–0.054. Wrong lines sit apart:
// a border drawn 12% of the frame off ≥0.065, a perpendicular line ≥0.07,
// tracing a coastline instead ≥0.09.
export const BOUNDARY_TOLERANCE: { [difficulty in GameDifficulty]: number } = {
  easy: 0.055,
  normal: 0.04,
  hard: 0.032,
}

/** A drawn line must cover this share of the true border's arc length —
 *  deviation alone lets a token stub pass on a short border. */
export const BOUNDARY_MIN_COVERAGE = 0.45

// Drawable-border guards: enough vertices to be a line worth recalling, and
// long enough relative to the merged frame to be drawable at all (an
// archipelago adjacency or a sliver contact fails both).
const BOUNDARY_MIN_VERTICES = 8
const BOUNDARY_MIN_LENGTH_RATIO = 0.18
const BOUNDARY_FRAME_PAD = 0.08

export interface BoundaryScene {
  /** The erased border, in map space. */
  line: OutlinePoint[]
  /** Padded bounding box of both mainlands: x, y, width, height. */
  frame: [number, number, number, number]
  /** The frame's longer side — the deviation normalizer. */
  span: number
  /** Each country's mainland ring, in `countries` order. */
  rings: [OutlinePoint[], OutlinePoint[]]
  /** The blob's visible outline: each ring minus the shared border. */
  coasts: OutlinePoint[][]
}

const boundarySceneCache = new Map<string, BoundaryScene | undefined>()

/**
 * Everything the Boundary Commission derives from a pair: the dealer's
 * drawability guard, the server verdict and the client's blob + reveal all
 * resolve through here — the true line never rides the snapshot.
 */
export const boundaryScene = (
  countries: [ISOCountryCode, ISOCountryCode]
): BoundaryScene | undefined => {
  // Keyed by the dealt order — rings come back in `countries` order
  const cacheKey = countries.join('|')
  if (boundarySceneCache.has(cacheKey)) return boundarySceneCache.get(cacheKey)

  const build = (): BoundaryScene | undefined => {
    const [a, b] = countries
    const ringA = MAP_PATHS[a] ? largestRing(MAP_PATHS[a]) : undefined
    const ringB = MAP_PATHS[b] ? largestRing(MAP_PATHS[b]) : undefined
    if (!ringA || !ringB) return undefined

    const line = sharedBoundary(ringA, ringB)
    if (!line || line.length < BOUNDARY_MIN_VERTICES) return undefined

    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const [x, y] of [...ringA, ...ringB]) {
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
    const span = Math.max(maxX - minX, maxY - minY)
    if (span <= 0 || polylineLength(line) / span < BOUNDARY_MIN_LENGTH_RATIO) return undefined

    const pad = span * BOUNDARY_FRAME_PAD
    return {
      line,
      frame: [minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2],
      span,
      rings: [ringA, ringB],
      coasts: [...unsharedRuns(ringA, ringB), ...unsharedRuns(ringB, ringA)],
    }
  }

  const scene = build()
  boundarySceneCache.set(cacheKey, scene)
  return scene
}

/**
 * The pass/fail ruling, shared by the server handler and the client's result
 * beat: the drawn line must cover the border and stay inside the tolerance
 * corridor. Garbage submissions fail, they don't throw — only a `_type`
 * mismatch is a client bug.
 */
export const isBoundaryDrawnWithin = (
  challenge: BoundaryChallenge,
  drawn: [number, number][]
): boolean => {
  const scene = boundaryScene(challenge.countries)
  if (!scene || !Array.isArray(drawn)) return false
  const line = drawn.filter(
    (point): point is OutlinePoint =>
      Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1])
  )
  if (line.length < 2) return false
  if (polylineLength(line) < polylineLength(scene.line) * BOUNDARY_MIN_COVERAGE) return false
  return boundaryDeviation(line, scene.line) / scene.span <= challenge.tolerance
}

const getBoundaryChallenge = (
  pool: ISOCountryCode[],
  difficulty: GameDifficulty
): BoundaryChallenge | undefined => {
  const poolSet = new Set(pool)
  // Difficulty picks the border: easy runs stay between map-findable
  // landmasses (France–Spain, not Moldova–Romania); hard opens the atlas.
  const familiarEnough = (a: ISOCountryCode, b: ISOCountryCode) => {
    if (difficulty === 'easy') return isLargeCountry(a) && isLargeCountry(b)
    if (difficulty === 'normal') return isLargeCountry(a) || isLargeCountry(b)
    return true
  }

  for (const country of shuffleArray([...pool])) {
    for (const neighbour of shuffleArray([...(BORDERS[country] ?? [])])) {
      if (!poolSet.has(neighbour) || !familiarEnough(country, neighbour)) continue
      if (!boundaryScene([country, neighbour])) continue
      return {
        _type: 'boundary-challenge',
        countries: [country, neighbour],
        tolerance: BOUNDARY_TOLERANCE[difficulty],
      }
    }
  }
  return undefined
}

/**
 * Why the line runs where it does — the reveal captions the borders whose
 * story the atlas can stand behind (crest, river, treaty meridian). Keyed by
 * the sorted ISO pair.
 */
export const BORDER_STORIES: Partial<Record<string, string>> = {
  'ES|FR':
    'The line rides the crest of the Pyrenees, fixed by treaty in 1659 — one of Europe’s oldest unchanged borders.',
  'AR|CL':
    'The border follows the highest crests of the Andes and the continental water divide — the world’s longest mountain border.',
  'CA|US':
    'West of Lake of the Woods the line is simply the 49th parallel — an 1818 treaty latitude, drawn straight through mountains and prairie alike.',
  'EG|LY':
    'A ruler-straight colonial line along the 25th meridian east, drawn across the Sahara in 1925.',
  'EG|SD': 'The 22nd parallel north, ruled across the desert by Britain in 1899.',
  'IN|PK': 'The Radcliffe Line — drawn in just five weeks in 1947 to partition British India.',
  'NO|SE':
    'The line tracks the ridge of the Scandinavian Mountains — the Kølen — from south to north.',
  'ES|PT':
    'Largely fixed by the Treaty of Alcañices in 1297 — among the world’s oldest borders, with long stretches carried by the Douro and Guadiana rivers.',
  'DE|PL': 'The Oder–Neisse line: two rivers, adopted as the border after 1945.',
  'MX|US':
    'East of El Paso the border IS the Rio Grande; westward it runs as survey lines from the 1848 Treaty of Guadalupe Hidalgo.',
  'KZ|UZ':
    'A 1920s Soviet internal boundary that became international overnight in 1991, skirting the Kyzylkum desert toward the Aral Sea.',
  'NA|ZA': 'The Orange River carries the border all the way to the Atlantic.',
  'DO|HT':
    'Hispaniola was split between Spain and France in 1697 — the island still wears that line.',
  'FI|SE': 'The Torne river valley, fixed in 1809 when Russia took Finland from Sweden.',
  'BG|RO': 'The Danube carries most of the line before it cuts overland to the Black Sea.',
  'CH|IT': 'The Alpine watershed — a border that legally moves as the glaciers defining it melt.',
  'FR|IT':
    'The crest of the Alps from Mont Blanc to the Mediterranean, settled when Savoy and Nice joined France in 1860.',
  'CN|NP': 'The high Himalaya — the line runs across the summit of Mount Everest itself.',
  'LA|TH': 'The Mekong carries the border for most of its run.',
  'AR|PY': 'Rivers nearly end to end — the Pilcomayo, Paraguay and Paraná draw the line.',
}

export const boundaryStory = (countries: [ISOCountryCode, ISOCountryCode]): string | undefined =>
  BORDER_STORIES[[...countries].sort().join('|')]

/** Rows the language scorecard shows before it starts counting the tail. */
export const LANGUAGE_REVEAL_ROWS = 8

/**
 * Every country that speaks the language, most populous first — the verdict's
 * accept set and the reveal's roster read the same order.
 */
export const languageSpeakers = (language: string): ISOCountryCode[] =>
  (Object.keys(COUNTRIES) as ISOCountryCode[])
    .filter(isoCode => speaksLanguage(isoCode, language))
    .sort(
      (a, b) =>
        (COUNTRIES[b].people.population?.amount ?? 0) -
        (COUNTRIES[a].people.population?.amount ?? 0)
    )

/** Do the country's top exports include the commodity? */
export const exportsCommodity = (isoCode: ISOCountryCode, commodity: string): boolean =>
  (COUNTRIES[isoCode].economics.exports ?? []).includes(commodity)

/** The scales weigh-in — shared by the verdict and the client's beam card. */
export const weighScalesPicks = (
  challenge: ScalesChallenge,
  picks: ISOCountryCode[]
): { combined: number; target: Amount<string>; balanced: boolean } | undefined => {
  const target = getValueByAccessorID(challenge.target, challenge.accessorId)
  if (!target?.amount) return undefined
  let combined = 0
  for (const isoCode of picks) {
    combined += getValueByAccessorID(isoCode, challenge.accessorId)?.amount ?? 0
  }
  const balanced =
    combined >= target.amount * (1 - challenge.tolerance) &&
    combined <= target.amount * (1 + challenge.tolerance)
  return { combined, target, balanced }
}

/** The cities a Nocturne stage deals: its country's top `cityCount` lights. */
export const nocturneCities = (challenge: Pick<CityNocturneChallenge, 'country' | 'cityCount'>) =>
  (CITY_LIGHTS[challenge.country] ?? []).slice(0, challenge.cityCount)

export const nocturneDealtCities = (challenge: CityNocturneChallenge): Set<string> =>
  new Set(nocturneCities(challenge).map(city => city.name))

/** Whether a `final-light` name counts: one of the stage's own and in time. */
export const acceptsFinalLight = (
  item: FinalChallengeItem,
  difficulty: GameDifficulty,
  deadline: number | undefined,
  name: string,
  at: number
): boolean =>
  finalLightInTime(item, difficulty, deadline, name, at) &&
  (item._type !== 'city-nocturne-challenge' || nocturneDealtCities(item).has(name))

/** A question answered over several taps, each spent for good as it lands. */
export type MultiPickChallenge =
  BirthOrderChallenge | GatecrashersChallenge | EndonymChallenge | DiasporaChallenge

export const isMultiPick = (item: FinalChallengeItem | undefined): item is MultiPickChallenge =>
  item?._type === 'birth-order-challenge' ||
  item?._type === 'gatecrashers-challenge' ||
  item?._type === 'endonym-challenge' ||
  item?._type === 'diaspora-challenge'

/** A question one country on the map answers: the first tap selects it, a
 *  second locks it in. */
export const confirmsMapTap = (item: FinalChallengeItem): boolean => {
  switch (item._type) {
    case 'region-challenge':
    case 'max-challenge':
    case 'min-challenge':
    case 'language-challenge':
    case 'made-challenge':
    case 'treaty-challenge':
      return true
    case 'change-challenge':
      return item.decadeTolerance === undefined
    default:
      return false
  }
}

/** One multi-pick tap as `spend-pick` carries it: beats may repeat a country. */
export const finalPick = (beat: number, isoCode: ISOCountryCode): string => `${beat}:${isoCode}`

/** The taps a seat has spent on its question, in beat order. */
export const spentFinalPicks = (spent: readonly string[] | undefined): ISOCountryCode[] =>
  (spent ?? []).map(pick => pick.slice(pick.indexOf(':') + 1)).filter(isValidISOCode)

export const finalPickHits = (
  item: EndonymChallenge | DiasporaChallenge,
  picks: readonly ISOCountryCode[]
): number =>
  picks.filter((isoCode, beat) => {
    switch (item._type) {
      case 'endonym-challenge':
        return item.countries[beat] === isoCode
      default:
        return !!item.accepted[beat]?.includes(isoCode)
    }
  }).length

/** Cards a one-at-a-time question deals. */
export const finalPickBeats = (item: EndonymChallenge | DiasporaChallenge): number =>
  item._type === 'endonym-challenge' ? item.countries.length : item.origins.length

/** The pass is made, or can no longer be: the question takes no more taps. */
export const finalPicksDecided = (
  item: MultiPickChallenge,
  picks: readonly ISOCountryCode[]
): boolean => {
  if (item._type === 'birth-order-challenge') {
    const { won, lost } = replayBirthOrder(item, picks)
    return won || lost
  }
  if (item._type === 'gatecrashers-challenge') {
    const { won, lost } = replayDoor(item, picks)
    return won || lost
  }
  const hits = finalPickHits(item, picks)
  return hits >= item.quota || hits + finalPickBeats(item) - picks.length < item.quota
}

/** Whether a tap counts as an answer at all: a country already found, or the
 *  country of birth itself, is a misclick and costs nothing. */
export const countsAsFinalPick = (
  item: MultiPickChallenge,
  picks: readonly ISOCountryCode[],
  isoCode: ISOCountryCode
): boolean => {
  if (finalPicksDecided(item, picks)) return false
  switch (item._type) {
    case 'birth-order-challenge':
      return countsAsBirthPick(item, picks, isoCode)
    case 'gatecrashers-challenge':
      return countsAtDoor(item, picks, isoCode)
    case 'endonym-challenge':
      return !item.countries.some((dealt, beat) => dealt === isoCode && picks[beat] === isoCode)
    default:
      return item.origins[picks.length] !== isoCode
  }
}

export const acceptsFinalPick = (
  item: FinalChallengeItem,
  spent: readonly string[],
  pick: string
): boolean => {
  const [isoCode] = spentFinalPicks([pick])
  return (
    isMultiPick(item) &&
    isoCode !== undefined &&
    pick === finalPick(spent.length, isoCode) &&
    countsAsFinalPick(item, spentFinalPicks(spent), isoCode)
  )
}

/**
 * The answer a recorded question is graded on: the names a lit stage's
 * `final-light` record kept, whatever the submit carried; or a multi-pick
 * question's spent taps, which the submit may extend but never replace.
 * Undefined for every other question.
 */
export const recordedFinalAnswer = (
  item: FinalChallengeItem,
  { lit, spent }: Pick<SeatCursor, 'lit' | 'spent'>,
  submitted?: FinalChallengeAnswer
): FinalChallengeAnswer | undefined => {
  switch (item._type) {
    case 'sunset-blitz-challenge':
      return { _type: item._type, namedCountries: (lit ?? []).filter(isValidISOCode) }
    case 'city-nocturne-challenge':
      return { _type: item._type, namedCities: [...(lit ?? [])] }
    case 'birth-order-challenge':
    case 'gatecrashers-challenge':
    case 'endonym-challenge':
    case 'diaspora-challenge': {
      if (submitted && submitted._type !== item._type) return submitted
      const held = spentFinalPicks(spent)
      const rest = submitted && 'isoCodes' in submitted ? submitted.isoCodes : []
      return { _type: item._type, isoCodes: [...held, ...rest.slice(held.length)] }
    }
    default:
      return undefined
  }
}

/**
 * The single verdict for a final-challenge answer, shared by the server
 * handler and the client's result beat. Property questions ("speaks X",
 * "exports Y") accept ANY qualifying country, and the min/max extremes accept
 * exact value ties — several countries can share the dealt extreme (seven tie
 * on the smallest refugee count), so
 * the one that happened to sort first must not be the only right answer.
 * Throws on an answer whose shape doesn't match the question — that's a
 * client bug, and the caller must not consume a life (or a question) for it.
 */
export const isCorrectFinalAnswer = ({
  challenge,
  submittedAnswer,
}: {
  challenge: FinalChallengeItem
  submittedAnswer: FinalChallengeAnswer
}): boolean => {
  const throwTypeMismatch = (): never => {
    throw new TypeError(`Challenge type mismatch: ${submittedAnswer._type || challenge._type}`)
  }

  switch (challenge._type) {
    case 'region-challenge': {
      if (submittedAnswer._type !== 'region-challenge') return throwTypeMismatch()
      return COUNTRIES[challenge.country].region === submittedAnswer.region
    }
    case 'max-challenge':
    case 'min-challenge': {
      // Narrows away every variant without a single-country answer
      // (region picks a region, sunset-blitz submits a country list).
      if (!('isoCode' in submittedAnswer)) return throwTypeMismatch()
      if (!isValidISOCode(submittedAnswer.isoCode)) return false
      if (submittedAnswer.isoCode === challenge.country) return true
      const dealt = getValueByAccessorID(challenge.country, challenge.accessorId)?.amount
      const submitted = getValueByAccessorID(submittedAnswer.isoCode, challenge.accessorId)?.amount
      return dealt !== undefined && submitted === dealt
    }
    case 'language-challenge': {
      if (!('isoCode' in submittedAnswer)) return throwTypeMismatch()
      if (!isValidISOCode(submittedAnswer.isoCode)) return false
      return acceptsSpeaker(submittedAnswer.isoCode, challenge.language)
    }
    case 'treaty-challenge': {
      if (submittedAnswer._type !== challenge._type) return throwTypeMismatch()
      return submittedAnswer.isoCode === challenge.holdout
    }
    // Positional: pick i answers beat i, so the right country tapped on the
    // wrong beat counts for nothing.
    case 'endonym-challenge':
    case 'diaspora-challenge': {
      if (submittedAnswer._type !== challenge._type) return throwTypeMismatch()
      return finalPickHits(challenge, submittedAnswer.isoCodes) >= challenge.quota
    }
    case 'birth-order-challenge': {
      if (submittedAnswer._type !== 'birth-order-challenge') return throwTypeMismatch()
      return replayBirthOrder(challenge, submittedAnswer.isoCodes).won
    }
    case 'gatecrashers-challenge': {
      if (submittedAnswer._type !== 'gatecrashers-challenge') return throwTypeMismatch()
      return replayDoor(challenge, submittedAnswer.isoCodes).won
    }
    case 'made-challenge': {
      if (submittedAnswer._type !== 'made-challenge') return throwTypeMismatch()
      if (!isValidISOCode(submittedAnswer.isoCode)) return false
      return madeAcceptedCountries(challenge.commodity).has(submittedAnswer.isoCode)
    }
    case 'scales-challenge': {
      if (submittedAnswer._type !== 'scales-challenge') return throwTypeMismatch()
      const picks = [...new Set(submittedAnswer.isoCodes)].filter(isValidISOCode)
      if (!picks.length || picks.length > challenge.maxPicks || picks.includes(challenge.target)) {
        return false
      }
      return !!weighScalesPicks(challenge, picks)?.balanced
    }
    case 'city-nocturne-challenge': {
      if (submittedAnswer._type !== 'city-nocturne-challenge') return throwTypeMismatch()
      const dealt = nocturneDealtCities(challenge)
      const lit = [...new Set(submittedAnswer.namedCities)].filter(name => dealt.has(name))
      return lit.length >= challenge.quota
    }
    case 'boundary-challenge': {
      if (submittedAnswer._type !== 'boundary-challenge') return throwTypeMismatch()
      return isBoundaryDrawnWithin(challenge, submittedAnswer.drawn)
    }
    case 'yearbook-challenge': {
      if (submittedAnswer._type !== 'yearbook-challenge') return throwTypeMismatch()
      const year = yearbookYear(challenge)
      return (
        year !== undefined &&
        Number.isFinite(submittedAnswer.year) &&
        Math.abs(submittedAnswer.year - year) <= challenge.tolerance
      )
    }
    case 'change-challenge': {
      if (submittedAnswer._type !== 'change-challenge') return throwTypeMismatch()
      if (!isValidISOCode(submittedAnswer.isoCode)) return false
      if (!changeAccepted(challenge).includes(submittedAnswer.isoCode)) return false
      // Tap-only difficulties stop here; where the decade is asked, both halves
      // must land. A missing dial is a wrong answer, not a malformed one.
      // Compared against undefined, not falsiness: a tolerance of 0 means the
      // decade must be exact, NOT that the round stopped asking for one.
      if (challenge.decadeTolerance === undefined) return true
      const decade = changeDecade(challenge)
      return (
        decade !== undefined &&
        submittedAnswer.decade !== undefined &&
        Number.isFinite(submittedAnswer.decade) &&
        Math.abs(submittedAnswer.decade - decade) <= challenge.decadeTolerance
      )
    }
    case 'sunset-blitz-challenge': {
      if (submittedAnswer._type !== 'sunset-blitz-challenge') return throwTypeMismatch()
      const named = new Set(
        submittedAnswer.namedCountries.filter(isoCode => challenge.countries.includes(isoCode))
      )
      return named.size >= sunsetQuota(challenge)
    }
  }
  return throwTypeMismatch()
}

/** The question's title card: the mode's name, and how it is played and passed. */
export const finalChallengeBriefing = (
  challenge: FinalChallengeItem
): { name: string; rule: string } => {
  switch (challenge._type) {
    case 'region-challenge':
      return {
        name: 'Home Region',
        rule: 'Tap any country in the right region, then tap again to lock it in.',
      }
    case 'min-challenge':
    case 'max-challenge':
      return {
        name: 'Highs and Lows',
        rule: challenge.lineup
          ? `One of these ${challenge.lineup.length} ranks ${challenge._type === 'max-challenge' ? 'highest' : 'lowest'} of all. Tap its flag, then watch where each one really stands.`
          : `Tap the one country that ranks ${challenge._type === 'max-challenge' ? 'highest' : 'lowest'}, then tap it again to lock it in.`,
      }
    case 'language-challenge':
      return {
        name: 'Mother Tongue',
        rule: 'Any country where the language is widely spoken counts. Tap it, then tap again to lock it in.',
      }
    case 'gatecrashers-challenge':
      return {
        name: 'Gatecrashers',
        rule: `${challenge.lineup.length} countries are at the door, and ${gatecrashers(challenge).length} are not on the list. Tap the ones that don’t belong. You can slip ${challenge.slips === 1 ? 'once' : `${challenge.slips} times`}.`,
      }
    case 'treaty-challenge':
      return {
        name: 'Odd One Out',
        rule: 'Every country lit on the map belongs, except one. Tap it twice to lock it in, or pick it from the list.',
      }
    case 'birth-order-challenge':
      return {
        name: 'Birth Order',
        rule: `${challenge.countries.length} countries light up. Tap them in the order they became independent, oldest first. ${challenge.slips ? 'You can slip once.' : 'One slip ends it.'}`,
      }
    case 'made-challenge':
      return {
        name: 'Made In',
        rule: 'Tap any of the world’s big exporters of the goods shown, then tap again to lock it in.',
      }
    case 'scales-challenge':
      return {
        name: 'The Scales',
        rule: 'Tap countries onto your side until the two sides should match, then weigh in. You get one weighing.',
      }
    case 'sunset-blitz-challenge':
      return {
        name: 'Sunset Blitz',
        rule: `Night crosses the map from the east. Type ${sunsetQuota(challenge)} countries before it reaches them.`,
      }
    case 'city-nocturne-challenge':
      return {
        name: 'City Nocturne',
        rule: `One country goes dark. Type ${challenge.quota} of its ${challenge.cityCount} biggest cities to light it up again.`,
      }
    case 'boundary-challenge':
      return {
        name: 'Boundary Commission',
        rule: 'A border has been rubbed out. Draw it back from end to end, then submit your line.',
      }
    case 'endonym-challenge':
      return {
        name: 'Their Own Name',
        rule: `Countries appear one at a time under their own names. Tap ${challenge.quota} of ${challenge.countries.length} right to pass.`,
      }
    case 'diaspora-challenge':
      return {
        name: 'New Homes',
        rule: `For each country shown, tap where most people born there but living abroad have settled. ${challenge.quota} of ${challenge.origins.length} right to pass.`,
      }
    case 'yearbook-challenge':
      return {
        name: 'The Yearbook',
        rule: `Headlines from one year arrive one by one. Commit early or wait for more, but be within ${challenge.tolerance} year${challenge.tolerance === 1 ? '' : 's'}.`,
      }
    case 'change-challenge':
      return {
        name: 'World of Change',
        rule:
          challenge.decadeTolerance === undefined
            ? 'Two satellite photos of one place, years apart. Tap the country it is in, then tap again to lock it in.'
            : 'Two satellite photos of one place, years apart. Tap the country and dial the decade the change began. Both must be right.',
      }
  }
}

export const getFinalChallengeDetails = ({
  challenge,
  regions = [],
}: {
  challenge: FinalChallengeItem
  /** The board being played — scopes min/max phrasing ("…in Europe"). */
  regions?: Game['regions']
}): { question: string } => {
  switch (challenge._type) {
    case 'language-challenge':
      return {
        question: `Select a country that speaks ${challenge.language}`,
      }
    case 'min-challenge':
    case 'max-challenge': {
      const { accessorId, _type } = challenge

      const { max, min } = finalChallengeMinMaxQuestion[accessorId]
      const scope = `in ${boardLabel(regions)}`

      return {
        question: `${_type === 'max-challenge' ? max : min} ${scope}`,
      }
    }
    case 'gatecrashers-challenge': {
      const club = ORGANIZATION_FACTS[challenge.organization].shortName
      const count = gatecrashers(challenge).length
      return {
        question: challenge.within
          ? `All ${challenge.lineup.length} are in ${ORGANIZATION_FACTS[challenge.within].shortName}. Which ${count} aren’t in ${club}?`
          : `Which ${count} of these countries aren’t in ${club}?`,
      }
    }
    case 'treaty-challenge': {
      return {
        question: `Which of these countries is not bound by the ${treatyMeta(challenge.treaty).shortName}?`,
      }
    }
    case 'region-challenge': {
      const country = COUNTRIES[challenge.country]
      return {
        question: `Which region is ${country.name.english} a part of?`,
      }
    }
    case 'scales-challenge': {
      const target = COUNTRIES[challenge.target]
      const stat = challenge.accessorId === 'people.population' ? 'population' : 'GDP'
      const percent = Math.round(challenge.tolerance * 100)
      return {
        question: `Balance the scales: pick up to ${challenge.maxPicks} countries whose combined ${stat} lands within ${percent}% of ${target.name.english}'s`,
      }
    }
    case 'sunset-blitz-challenge':
      return {
        question: `Night is falling — name ${sunsetQuota(challenge)} of these ${challenge.countries.length} countries before the dark takes them`,
      }
    case 'birth-order-challenge':
      return { question: 'Which became independent first? Tap them oldest to youngest' }
    case 'made-challenge':
      return {
        question: `Select a top exporter of ${challenge.commodity}`,
      }
    case 'city-nocturne-challenge':
      return {
        question: `Light up ${COUNTRIES[challenge.country].name.english} — type ${challenge.quota} of its ${challenge.cityCount} biggest cities`,
      }
    case 'boundary-challenge': {
      const [first, second] = challenge.countries
      return {
        question: `The ${COUNTRIES[first].name.english}–${COUNTRIES[second].name.english} border has been erased — draw where it runs`,
      }
    }
    case 'endonym-challenge':
      return {
        question: `Countries by their own names — one at a time. Tap ${challenge.quota} of ${challenge.countries.length} right`,
      }
    case 'diaspora-challenge':
      // "Born in", never "diaspora" — the data counts the foreign-born, and
      // descent communities are a different (and much larger) thing
      return {
        question: `Where have most people born in each country, but living abroad, settled? Tap ${challenge.quota} of ${challenge.origins.length} right`,
      }
    case 'yearbook-challenge':
      return {
        question: `One year made this front page — dial it in (±${challenge.tolerance} year${challenge.tolerance === 1 ? '' : 's'} counts)`,
      }
    case 'change-challenge':
      return {
        question:
          challenge.decadeTolerance === undefined
            ? 'This place changed — tap where on earth it is happening'
            : 'This place changed — tap where on earth, and dial the decade it started',
      }
    default:
      return {
        question: `Lazy, lazy get this implemented`,
      }
  }
}

/** Short stat nouns for lesson lines and the reveal card. */
export const FINAL_STAT_LABELS: { [accessor in MinMaxAccessorKeys]: string } = {
  'economics.gdpPerCapita': 'GDP per capita',
  'economics.militarySpending': 'Military spending',
  'gender.womenInParliament': 'Women in parliament',
  'people.population': 'Population',
  'humanRights.refugees': 'Refugees hosted',
  'health.obesity': 'Obesity rate',
  'government.happiness': 'Happiness score',
  'government.democracyIndex': 'Democracy index',
}

/**
 * Question stems WITHOUT a scope — the answer pool is the variant's, so the
 * phrasing must be too ("…in Europe", not "…in the world", or China really
 * is the right answer to a Europe board's population question).
 */
const finalChallengeMinMaxQuestion: {
  [accessor in MinMaxAccessorKeys]: { min: string; max: string }
} = {
  'economics.gdpPerCapita': {
    min: 'Select the country with the lowest GDP per capita',
    max: 'Select the country with the highest GDP per capita',
  },
  'economics.militarySpending': {
    min: 'Select the country with the lowest proportion of military spending',
    max: 'Select the country with the highest proportion of military spending',
  },
  'gender.womenInParliament': {
    max: 'Select the country with the highest proportion of women in parliament',
    min: 'Select the country with the lowest proportion of women in parliament',
  },
  'health.obesity': {
    max: 'Select the country with the highest incidence of obesity',
    min: 'Select the country with the lowest incidence of obesity',
  },
  'humanRights.refugees': {
    max: 'Select the country with the largest refugee population',
    min: 'Select the country with the smallest refugee population',
  },
  'people.population': {
    max: 'Select the most populous country',
    min: 'Select the least populous country',
  },
  'government.happiness': {
    max: 'Select the country with the highest World Happiness score',
    min: 'Select the country with the lowest World Happiness score',
  },
  'government.democracyIndex': {
    max: 'Select the country with the highest democracy index',
    min: 'Select the country with the lowest democracy index',
  },
}

// Soft parchment-friendly washes, one hue family apart per region, so the
// region board reads as one harmonious map instead of a shouting match:
// asia teal · europe cornflower · africa amber · n-america lavender ·
// oceania sage · middle-east dusty rose · s-america terracotta.
const REGION_COLORS: { [region in Region]: string } = {
  asia: 'hsla(178, 36%, 50%, 0.6)',
  europe: 'hsla(217, 52%, 62%, 0.6)',
  africa: 'hsla(35, 70%, 60%, 0.65)',
  'north-america': 'hsla(262, 32%, 62%, 0.55)',
  oceania: 'hsla(135, 32%, 52%, 0.6)',
  'middle-east': 'hsla(345, 42%, 62%, 0.6)',
  'south-america': 'hsla(12, 62%, 60%, 0.62)',
}

const TERRITORY_REGIONS: { [code in Exclude<MapCode, ISOCountryCode>]: Region } = {
  AI: 'north-america',
  AW: 'north-america',
  BM: 'north-america',
  CW: 'north-america',
  EH: 'africa',
  FK: 'south-america',
  FO: 'europe',
  GF: 'south-america',
  GL: 'north-america',
  GP: 'north-america',
  IC: 'africa',
  KY: 'north-america',
  MQ: 'north-america',
  MS: 'north-america',
  NC: 'oceania',
  PF: 'oceania',
  PN: 'oceania',
  PR: 'north-america',
  RE: 'africa',
  SX: 'north-america',
  TC: 'north-america',
  VC: 'north-america',
  VG: 'north-america',
  VI: 'north-america',
  YT: 'africa',
}

export const regionOfMapCode = (code: string): Region | undefined =>
  isValidISOCode(code)
    ? COUNTRIES[code]?.region
    : TERRITORY_REGIONS[code as keyof typeof TERRITORY_REGIONS]

export const COLOR_CODED_REGIONS = Object.fromEntries(
  worldRegions.map(region => [
    region,
    {
      color: REGION_COLORS[region],
      countries: [...ISOCountryCodes, ...Object.keys(TERRITORY_REGIONS)].filter(
        code => regionOfMapCode(code) === region
      ),
    },
  ])
) as { [region in Region]: CountryColorGrouping }
