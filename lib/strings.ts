/**
 * The one free-typed-answer normalizer: case, diacritics ("Côte d'Ivoire" →
 * "cote divoire"), apostrophes, punctuation collapsed to single spaces, and a
 * leading article dropped. Every typed-guess match (countries, empires, water
 * features, leaders) MUST route through this — normalizing both sides with
 * the same function is what makes the match hold.
 */
export const normalizeAnswer = (
  value: string,
  options: { articles?: readonly string[]; suffixes?: readonly string[]; digits?: boolean } = {}
): string => {
  const articles = options.articles ?? ['the']
  // Generic trailing words a guesser appends ("Yellow River") — stripped once,
  // never from a bare one-word answer (the regex needs a preceding space)
  const suffixes = options.suffixes ?? []
  const keep = options.digits === false ? /[^a-z]+/g : /[^a-z0-9]+/g
  const flattened = value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’]/g, '')
    .replace(keep, ' ')
    .trim()
  const led = articles.length
    ? flattened.replace(new RegExp(`^(?:${articles.join('|')}) `), '')
    : flattened
  return suffixes.length ? led.replace(new RegExp(` (?:${suffixes.join('|')})$`), '') : led
}

/**
 * The one edit distance: Damerau–Levenshtein (adjacent transpositions count
 * as one edit — the typo fast typists actually make), optionally capped at
 * `budget`: anything beyond returns `budget + 1`.
 */
export const editDistance = (a: string, b: string, budget = Number.POSITIVE_INFINITY): number => {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > budget) return budget + 1

  let twoAgo: number[] = []
  let oneAgo = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    let rowMinimum = i
    for (let j = 1; j <= b.length; j++) {
      let cost = Math.min(
        oneAgo[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        oneAgo[j] + 1,
        row[j - 1] + 1
      )
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        cost = Math.min(cost, twoAgo[j - 2] + 1)
      }
      row.push(cost)
      if (cost < rowMinimum) rowMinimum = cost
    }
    if (rowMinimum > budget) return budget + 1
    twoAgo = oneAgo
    oneAgo = row
  }

  return oneAgo[b.length]
}

/** Edits a typed word may spend before it stops being a typo — short words get
 *  none, so a prefix never fishes up an answer. */
export const typoBudget = (length: number): number => (length >= 7 ? 2 : length >= 4 ? 1 : 0)

/**
 * How an already-normalized name sounds, roughly: two spellings of one sound
 * ("filipines", "wagadugu") fold together where edit distance alone gives up.
 * Compare folds with folds, never with a plain name.
 */
export const soundKey = (normalized: string): string =>
  normalized
    .replace(/[cs]h/g, 'x')
    .replace(/ph/g, 'f')
    .replace(/([bdgkrt])h/g, '$1')
    .replace(/ou|oo/g, 'u')
    .replace(/ee|ea|y/g, 'i')
    .replace(/w/g, 'u')
    .replace(/c(?=[ei])|z/g, 's')
    .replace(/ck|c|q/g, 'k')
    .replace(/(.)\1+/g, '$1')

export const extractNumbers = (string: string): number[] => {
  const NUMERIC_REGEXP = /[-]{0,1}[\d]*[.]{0,1}[\d]+/g
  const matches = string.match(NUMERIC_REGEXP)
  if (!matches) return []

  return matches.map(match => Number(match))
}

const MAGNITUDES: Record<string, number> = { million: 1e6, billion: 1e9, trillion: 1e12 }

/** "1.284 million sq km" → "1284000 sq km"; commas must already be stripped. */
export const expandMagnitudes = (text: string): string =>
  text.replace(/(\d*\.?\d+) (million|billion|trillion)\b/gi, (_, figure: string, word: string) =>
    String(Math.round(Number(figure) * MAGNITUDES[word.toLowerCase()]!))
  )

export const extractYears = (string: string): number[] => {
  const YEARS_REGEXP = /(?:(?:18|19|20|21)[0-9]{2})/g
  const matches = string.match(YEARS_REGEXP)
  if (!matches) return []

  return matches.map(match => Number(match))
}

export const removeAfterCharacter = (string: string, character: string) => {
  return string.split(character).shift() || ''
}

export const extractParentheticals = (string: string): string[] => {
  const matches = string.match(/\(([^)]+)\)/g)
  if (!matches) return []

  return matches.map(match => match)
}

export const getPercentages = (string: string): number[] => {
  const matches = string.match(/\b(?<!\.)(?!0+(?:\.0+)?%)(?:\d|[1-9]\d|100)(?:(?<!100)\.\d+)?%/g)
  if (!matches) return []

  return matches.map(match => Number(match.replace('%', '')))
}

export const baseEncode = (data: string) => {
  try {
    return btoa(data)
  } catch {
    return Buffer.from(data).toString('base64')
  }
}

/** First letter up, rest untouched — prose starts ("the Ottoman Empire" → "The Ottoman Empire"). */
export const sentenceCase = (value: string): string =>
  value ? `${value[0].toUpperCase()}${value.slice(1)}` : value

const TAKES_THE =
  /\b(Union|Empire|Federation|Republic|Kingdom|Confederation|Free State|Free City|Protectorate|Mandate|Territory|Territories|Colony|Emirates|States|Islands|Coast|Commonwealth|Dominion|Raj|Sultanate|Emirate|Khanate|Duchy|Principality|Netherlands|Gambia|Philippines|Bahamas|Belgian Congo|French Congo|Anglo-Egyptian Sudan|Holy See|Maldives)\b/

/** A polity's name as prose uses it: "the Soviet Union", "the Gold Coast",
 *  but "Ghana". */
export const withArticle = (name: string): string =>
  TAKES_THE.test(name) && !/^the\b/i.test(name) ? `the ${name}` : name

/** "north-america" → "North America" — the one kebab/slug humanizer. */
export const titleCase = (value: string): string =>
  value.replace(/-/g, ' ').replace(/\b\w/g, character => character.toUpperCase())

/**
 * "Chad, Niger and Nigeria" — the one prose list join. Reveal copy names
 * countries, clubs and treaties in runs, and `join(', ')` leaves every one of
 * them reading like a spreadsheet cell.
 */
export const listJoin = (values: readonly string[], conjunction = 'and'): string =>
  values.length > 1
    ? `${values.slice(0, -1).join(', ')} ${conjunction} ${values[values.length - 1]}`
    : (values[0] ?? '')
