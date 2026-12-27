import { COUNTRIES } from '~~/data/countries.gen'
import { ISOCountryCodes } from '~~/data/iso-codes.gen'
import { OTHER_CAPITALS } from '~~/data/static/capital-seats'
import { CITY_OTHER_NAMES } from '~~/data/static/city-other-names'
import { ATLAS_SPELLINGS } from './atlas-chain'
import { countryName, countrySpellings } from './country'
import { editDistance, normalizeAnswer, soundKey, typoBudget } from './strings'
import { clampScore } from './scoring'
import type { GroupChallengeAccessorId } from '~~/types/challenges/group-challenge.type'
import type {
  UniqueBoardCell,
  UniqueCategoryId,
  UniqueOrBustChallenge,
} from '~~/types/challenges/group-modes.type'
import type { GameDifficulty } from '~~/types/game.types'
import { isValidISOCode, type ISOCountryCode } from '~~/types/geography.types'

/**
 * Unique or Bust's single source: the category registers, the letter pools,
 * and the duplicate-cancel collision resolve. The dealer, the server's beat
 * engine, the answer validator and the client's suggestion lists all read the
 * same functions — the two sides of the wire must never grow separate ideas of
 * what "a river starting with M" is.
 */

import { MEGACITY_MINIMUM_POPULATION } from '~~/types/city.type'

export { MEGACITY_MINIMUM_POPULATION }

/** The board, in slot order — every deal carries all four. */
export const UNIQUE_BOARD: UniqueCategoryId[] = ['country', 'capital', 'river', 'megacity']

export const UNIQUE_CATEGORIES: {
  [id in UniqueCategoryId]: {
    label: string
    prompt: string
    /** The category's subtle emblem, through StatTopicIcon's two channels. */
    icon: { topic?: string; accessor?: GroupChallengeAccessorId }
  }
} = {
  country: { label: 'Country', prompt: 'A country', icon: { topic: 'geography' } },
  capital: { label: 'Capital', prompt: 'A capital city', icon: { topic: 'relations.embassy' } },
  river: { label: 'River', prompt: 'A river', icon: { accessor: 'geography.area.water' } },
  megacity: {
    label: 'Million-city',
    prompt: 'A city over a million',
    icon: { accessor: 'people.urbanization' },
  },
}

export const UNIQUE_TUNING: {
  [difficulty in GameDifficulty]: { durationSeconds: number }
} = {
  easy: { durationSeconds: 90 },
  normal: { durationSeconds: 75 },
  hard: { durationSeconds: 60 },
}

/** Redis key for the round's live answer sheet — the player-secret pattern:
 *  never rides a broadcast, deleted once the scores settle. */
export const uniqueKey = (gameId: string, roundIndex: number) =>
  `${gameId}:unique-or-bust:${roundIndex}`

/** One register entry — shaped so views can feed it straight to SuggestInput. */
export interface UniqueEntry {
  id: string
  name: string
  /** Other real names: each files the entry under its own letter. */
  known?: readonly string[]
  /** Accepted alternate spellings — matched, never displayed or filed. */
  aliases?: string[]
}

export type UniqueRegisters = Record<UniqueCategoryId, UniqueEntry[]>

/** The live answer sheet as the redis blob stores it: entry ids only. */
export type UniqueAnswerSheet = {
  [playerId: string]: Partial<Record<UniqueCategoryId, string>>
}

/** The one normalizer for matching AND collision-keying: two picks whose
 *  names normalize alike are the same word, wherever they came from. */
export const uniqueNameKey = (name: string): string =>
  normalizeAnswer(name).replace(/\bst\b/g, 'saint')

/** A river's word: "Yellow River", "River Thames" and "Thames" drop the generic. */
export const riverNameKey = (value: string): string =>
  normalizeAnswer(value, { articles: ['the river', 'river', 'the'], suffixes: ['river'] })

/** The board letter an entry files under (lowercase), from its canonical name. */
export const uniqueLetterOf = (entry: Pick<UniqueEntry, 'name'>): string =>
  uniqueNameKey(entry.name).charAt(0)

/** The entry as the dealt letter knows it — Mumbai is Bombay on a B board — or
 *  undefined when none of its names start there. */
const filedUnder = (entry: UniqueEntry, letter: string): UniqueEntry | undefined => {
  const wanted = letter.toLowerCase()
  if (uniqueLetterOf(entry) === wanted) return entry
  const name = entry.known?.find(other => uniqueLetterOf({ name: other }) === wanted)
  return name ? { ...entry, name } : undefined
}

const dcSpellings = (name: string) =>
  /, D\.C\.$/.test(name) ? [name.replace(/, D\.C\.$/, ''), name.replace(/, D\.C\.$/, ' DC')] : []

/** The country a capital or city entry belongs to — its id leads with the ISO code. */
export const uniqueEntryCountry = (id: string): ISOCountryCode | undefined => {
  const isoCode = id.split(':')[0]!
  return isValidISOCode(isoCode) ? isoCode : undefined
}

/** The registers are the whole world whatever board the game is on, so one
 *  build serves every deal, grade and suggestion. */
let registers: Promise<UniqueRegisters> | undefined

export const uniqueRegisters = (): Promise<UniqueRegisters> => {
  if (registers) return registers
  const built = buildRegisters()
  registers = built
  // Never memoize a failure: a transient chunk-import hiccup cached here
  // would poison every later deal and grade until the process restarted.
  built.catch(() => {
    if (registers === built) registers = undefined
  })
  return built
}

const capitalEntries = (
  isoCode: ISOCountryCode,
  spellings: readonly string[],
  official: string | undefined
): UniqueEntry[] => {
  const listed = COUNTRIES[isoCode].geography.capital.name ?? ''
  const others = OTHER_CAPITALS[isoCode]
  const seats: string[] = []
  // A country with several capitals lists them all; the rest have one, whose
  // two sources often only spell it differently (Tarawa, South Tarawa).
  for (const name of [...(others ?? []), ...(others && listed.includes(', ') ? [] : [listed])]) {
    const taken = seats
      .flatMap(seat => [seat, ...(CITY_OTHER_NAMES[isoCode]?.[seat] ?? [])])
      .map(uniqueNameKey)
    if (name && !taken.includes(uniqueNameKey(name))) seats.push(name)
  }
  const isOfficial = (name: string) =>
    !others || (!!official && uniqueNameKey(official) === uniqueNameKey(name))
  return seats.map((name, index) => ({
    id: index ? `${isoCode}:${name}` : isoCode,
    name,
    known: CITY_OTHER_NAMES[isoCode]?.[name],
    aliases: [...dcSpellings(name), ...(isOfficial(name) ? spellings : [])],
  }))
}

const buildRegisters = async (): Promise<UniqueRegisters> => {
  const [{ RIVERS }, { MILLION_CITIES }, { capitalSpellings }] = await Promise.all([
    import('~~/data/rivers.gen'),
    import('~~/data/million-cities.gen'),
    import('./capitals'),
  ])

  return {
    country: ISOCountryCodes.map(isoCode => ({
      id: isoCode,
      name: countryName(isoCode),
      known: ATLAS_SPELLINGS[isoCode],
      aliases: countrySpellings(isoCode),
    })),
    capital: ISOCountryCodes.flatMap(isoCode => {
      const spellings = capitalSpellings(isoCode)
      return capitalEntries(isoCode, spellings, spellings[0])
    }),
    river: RIVERS.map(({ name, known, alt }) => ({
      id: riverNameKey(name),
      name,
      known,
      aliases: alt,
    })),
    megacity: MILLION_CITIES.map(({ country, name, known, alt }) => ({
      id: `${country}:${name}`,
      name,
      known,
      aliases: alt,
    })),
  }
}

/** Real cities under the million line, so a miss can say so. */
export const uniqueSmallerCities = async (): Promise<ReadonlySet<string>> => {
  const { SMALLER_CITIES } = await import('~~/data/million-cities.gen')
  return new Set(SMALLER_CITIES.map(uniqueNameKey))
}

/** A category's answer pool for the dealt letter. */
export const uniqueEntriesForLetter = (entries: UniqueEntry[], letter: string): UniqueEntry[] => {
  return entries.flatMap(entry => filedUnder(entry, letter) ?? [])
}

/**
 * Letters every category can field at least `minimumDepth` answers for —
 * the dealer's viability filter (Q, X and friends fall out here naturally).
 * Depth counts DISTINCT words, not register entries: Hyderabad (IN) and
 * Hyderabad (PK) are one answer at this table — they cancel, so they can't
 * both count toward the pool the dealer promises.
 */
export const uniqueViableLetters = (registers: UniqueRegisters, minimumDepth: number): string[] =>
  'abcdefghijklmnopqrstuvwxyz'
    .split('')
    .filter(letter =>
      UNIQUE_BOARD.every(
        category =>
          new Set(
            uniqueEntriesForLetter(registers[category], letter).map(entry =>
              uniqueNameKey(entry.name)
            )
          ).size >= minimumDepth
      )
    )

/**
 * Integer per-category shares that sum exactly to the pot (largest remainder:
 * the first `pot mod count` slots carry the extra point). One rounded share
 * either overshot the pot on a full board or left it unreachable — the client
 * sums cells, the server clamps, and the two disagreed.
 */
export const uniqueCategoryShares = (maximumPoints: number, count: number): number[] => {
  const base = Math.floor(maximumPoints / count)
  const extras = maximumPoints - base * count
  return Array.from({ length: count }, (_, index) => (index < extras ? base + 1 : base))
}

/**
 * The words a player has already locked, as collision keys — the reuse gate.
 * One word never fills two blanks: Singapore the country, the capital and the
 * megacity are the same word at this table.
 */
export const uniqueUsedWordKeys = (
  registers: UniqueRegisters,
  challenge: Pick<UniqueOrBustChallenge, 'categories' | 'letter'>,
  row: Partial<Record<UniqueCategoryId, string>> | undefined
): Set<string> => {
  const keys = new Set<string>()
  for (const category of challenge.categories) {
    const id = row?.[category]
    const entry =
      id !== undefined ? uniqueEntryForAnswer(registers, category, challenge.letter, id) : undefined
    if (entry) keys.add(uniqueNameKey(entry.name))
  }
  return keys
}

/** The answer a slot id names, if it exists AND files under the dealt letter.
 *  The server-side validity check and the resolve both go through this. */
export const uniqueEntryForAnswer = (
  registers: UniqueRegisters,
  category: UniqueCategoryId,
  letter: string,
  id: string
): UniqueEntry | undefined => {
  const entry = registers[category].find(candidate => candidate.id === id)
  return entry && filedUnder(entry, letter)
}

/** What a typed answer turned out to be, for the blank it was written in. */
export type UniqueReading =
  | { kind: 'answer'; category: UniqueCategoryId; entry: UniqueEntry }
  /** A real answer, but for a blank already written. */
  | { kind: 'filled'; category: UniqueCategoryId; name: string }
  | { kind: 'wrong-letter'; name: string }
  | { kind: 'too-small' }
  /** A misspelling equally close to several answers. */
  | { kind: 'unclear'; names: string[] }
  | { kind: 'unknown' }

/** The keys a name answers to, strictest first: its own word, then the word
 *  without the generic players drop or add ("Mexico City", "Rio Negro"). */
const answerKeys = (category: UniqueCategoryId, name: string): string[] => {
  const own = category === 'river' ? riverNameKey(name) : uniqueNameKey(name)
  const bare =
    category === 'river'
      ? own.replace(/^rio /, '')
      : category === 'country'
        ? own
        : own.replace(/ city$/, '')
  return bare === own ? [own] : [own, bare]
}

/** Every key in the pool → its entry; an entry's own name always outranks
 *  another's looser spelling. */
const keyIndex = (
  category: UniqueCategoryId,
  pool: readonly UniqueEntry[]
): Map<string, UniqueEntry> => {
  const index = new Map<string, UniqueEntry>()
  const claim = (key: string | undefined, entry: UniqueEntry) => {
    if (key && !index.has(key)) index.set(key, entry)
  }
  for (const entry of pool) claim(answerKeys(category, entry.name)[0], entry)
  for (const entry of pool) {
    for (const name of entry.known ?? []) claim(answerKeys(category, name)[0], entry)
  }
  for (const entry of pool) {
    for (const name of [entry.name, ...(entry.known ?? []), ...(entry.aliases ?? [])]) {
      for (const key of answerKeys(category, name)) claim(key, entry)
    }
  }
  return index
}

const LONG_ANSWER = 10

/** Registers dealt best-known first, where the likelier of two near spellings is the first. */
const RANKED_BY_FAME: readonly UniqueCategoryId[] = ['river', 'megacity']

/** The entries a misspelling is closest to, one per distinct word. */
const closestEntries = (
  keys: readonly string[],
  index: Map<string, UniqueEntry>
): UniqueEntry[] => {
  let best = Number.POSITIVE_INFINITY
  let closest = new Map<string, UniqueEntry>()
  for (const typed of keys) {
    const budget = typoBudget(typed.length) + (typed.length >= LONG_ANSWER ? 1 : 0)
    if (!budget) continue
    const sound = soundKey(typed)
    for (const [key, entry] of index) {
      // Sounding alike still costs one edit: "Sene" is as near the Seine as the Senne.
      const distance = Math.min(
        editDistance(typed, key, budget),
        editDistance(sound, soundKey(key), budget - 1) + 1
      )
      if (distance > budget || distance > best) continue
      if (distance < best) closest = new Map()
      best = distance
      closest.set(uniqueNameKey(entry.name), entry)
    }
  }
  return [...closest.values()]
}

/**
 * Read a typed answer the way a fair table would: right blank first, then the
 * open blank it does fit, then why it can't stand, then the nearest spelling.
 * Real names are recognised before typos, so one is never bent into another.
 */
export const readUniqueAnswer = ({
  registers,
  challenge,
  category,
  filled,
  typed,
  smallerCities,
}: {
  registers: UniqueRegisters
  challenge: Pick<UniqueOrBustChallenge, 'categories' | 'letter'>
  category: UniqueCategoryId
  filled: readonly UniqueCategoryId[]
  typed: string
  smallerCities?: ReadonlySet<string>
}): UniqueReading => {
  const poolIndex = (slot: UniqueCategoryId) =>
    keyIndex(slot, uniqueEntriesForLetter(registers[slot], challenge.letter))
  const find = (slot: UniqueCategoryId, index: Map<string, UniqueEntry>) =>
    answerKeys(slot, typed)
      .map(key => index.get(key))
      .find(entry => !!entry)

  const pool = poolIndex(category)
  const own = find(category, pool)
  if (own) return { kind: 'answer', category, entry: own }

  const elsewhere = challenge.categories
    .filter(slot => slot !== category)
    .flatMap(slot => {
      const entry = find(slot, poolIndex(slot))
      return entry ? [{ category: slot, entry }] : []
    })
  const open = elsewhere.find(fit => !filled.includes(fit.category))
  if (open) return { kind: 'answer', ...open }

  const misfiled = find(category, keyIndex(category, registers[category]))
  if (misfiled) return { kind: 'wrong-letter', name: misfiled.name }
  if (category === 'megacity' && smallerCities?.has(uniqueNameKey(typed))) {
    return { kind: 'too-small' }
  }
  if (elsewhere[0]) {
    return { kind: 'filled', category: elsewhere[0].category, name: elsewhere[0].entry.name }
  }

  const closest = closestEntries(answerKeys(category, typed), pool)
  if (closest.length === 1 || (closest.length && RANKED_BY_FAME.includes(category))) {
    return { kind: 'answer', category, entry: closest[0]! }
  }
  if (closest.length) return { kind: 'unclear', names: closest.map(entry => entry.name) }
  return { kind: 'unknown' }
}

/** True once every seated player has locked every slot — the early finish. */
export const uniqueBoardComplete = (challenge: UniqueOrBustChallenge): boolean =>
  challenge.state.order.every(playerId =>
    challenge.categories.every(category => challenge.state.locked[playerId]?.includes(category))
  )

/**
 * Which blank the console should be writing into, given the one it is on now.
 * A still-open slot KEEPS focus — the caller re-runs this as snapshots land,
 * and a rival's lock must never move a player's cursor mid-word (that reroutes
 * the typed answer to another category's register). Focus only steps when the
 * current slot is spent, and then to the next open blank in board order —
 * never back to slot zero, which by mid-round is usually taken.
 * `undefined` means the player is all in.
 */
export const nextOpenCategory = (
  categories: UniqueCategoryId[],
  locked: UniqueCategoryId[],
  current: UniqueCategoryId
): UniqueCategoryId | undefined => {
  if (categories.includes(current) && !locked.includes(current)) return current
  return categories.find(category => !locked.includes(category))
}

/**
 * The reveal's collision grid and the scores, in one pass. Cells group by
 * normalized name, not register id — Córdoba (AR) and Córdoba (ES) are the
 * same word at a Scattergories table and cancel each other. A slot pays its
 * category's share of the pot (integer, the shares sum exactly to the pot)
 * only when exactly one player holds its word; empty and off-register slots
 * pay nothing.
 */
export const resolveUniqueCollisions = (
  challenge: UniqueOrBustChallenge,
  answers: UniqueAnswerSheet,
  registers: UniqueRegisters
): {
  results: { [category in UniqueCategoryId]?: UniqueBoardCell[] }
  scores: { [playerId: string]: { scored: number; maximum: number } }
} => {
  const shares = uniqueCategoryShares(challenge.maximumPoints, challenge.categories.length)
  const results: { [category in UniqueCategoryId]?: UniqueBoardCell[] } = {}
  const banked: { [playerId: string]: number } = {}

  for (const [categoryIndex, category] of challenge.categories.entries()) {
    const cells = new Map<string, UniqueBoardCell>()
    for (const playerId of challenge.state.order) {
      const id = answers[playerId]?.[category]
      const entry =
        id !== undefined
          ? uniqueEntryForAnswer(registers, category, challenge.letter, id)
          : undefined
      if (!entry) continue
      const key = uniqueNameKey(entry.name)
      const cell = cells.get(key) ?? { key, id: entry.id, name: entry.name, holders: [], scored: 0 }
      cell.holders.push(playerId)
      cells.set(key, cell)
    }

    for (const cell of cells.values()) {
      cell.scored = cell.holders.length === 1 ? shares[categoryIndex] : 0
      for (const holder of cell.holders) banked[holder] = (banked[holder] ?? 0) + cell.scored
    }
    results[category] = [...cells.values()].sort((a, b) => a.name.localeCompare(b.name))
  }

  const scores = Object.fromEntries(
    challenge.state.order.map(playerId => [
      playerId,
      {
        scored: clampScore(banked[playerId] ?? 0, challenge.maximumPoints),
        maximum: challenge.maximumPoints,
      },
    ])
  )
  return { results, scores }
}

/**
 * The settle scores, re-derived from the reveal grid already persisted on the
 * snapshot (`state.results` carries every holder and its per-holder pay).
 * The settle task uses THIS, never the redis answer sheet: the sheet's TTL is
 * stamped at write time while the game's refreshes on every save, so a settle
 * recovered long after the crash could find the words on the snapshot and the
 * sheet evaporated — and would silently bank zeros under a grid full of
 * answers. A pure function of the snapshot cannot drift from what it shows.
 */
export const uniqueScoresFromResults = (
  challenge: UniqueOrBustChallenge
): { [playerId: string]: { scored: number; maximum: number } } => {
  const banked: { [playerId: string]: number } = {}
  for (const cells of Object.values(challenge.state.results ?? {})) {
    for (const cell of cells) {
      for (const holder of cell.holders) banked[holder] = (banked[holder] ?? 0) + cell.scored
    }
  }
  return Object.fromEntries(
    challenge.state.order.map(playerId => [
      playerId,
      {
        scored: clampScore(banked[playerId] ?? 0, challenge.maximumPoints),
        maximum: challenge.maximumPoints,
      },
    ])
  )
}
