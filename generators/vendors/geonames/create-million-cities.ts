import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { ISOCountryCodes } from '~~/data/iso-codes.gen'
import { CITY_ENDONYMS } from '~~/data/static/city-endonyms'
import { CITY_OTHER_NAMES } from '~~/data/static/city-other-names'
import { parseCSV } from '~~/generators/lib/csv'
import { jsonParseLiteral } from '~~/generators/lib/emit'
import { resolveUnLocation } from '~~/generators/lib/un-names'
import { haversineKm } from '~~/lib/geo'
import { normalizeAnswer } from '~~/lib/strings'
import { MEGACITY_MINIMUM_POPULATION } from '~~/types/city.type'
import type { ISOCountryCode } from '~~/types/geography.types'
import type { MillionCity } from '~~/types/place-names.types'
import { dumpRows, typeableVariants, type DumpRow } from './dump'

/**
 * Every city over a million by ANY of three counts: its own limits (GeoNames),
 * or its metro area (UN World Urbanization Prospects 2018, Natural Earth).
 * City limits alone refuse Miami, Athens and Lisbon.
 *
 * WUP 2018 is a closed revision published only as a binary .xls, so its
 * million-plus rows are committed beside the migrant-stock generator as CSV.
 */
const NE_TAG = 'v5.1.2'
const NE_FILE = 'ne_10m_populated_places_simple'
const NE_URL = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NE_TAG}/geojson/${NE_FILE}.geojson`
const NE_CACHE_DIR = 'generators/vendors/naturalearth/.cache'
const WUP_FILE = 'generators/vendors/undesa/wup-2018-agglomerations.csv'
const OUTPUT_FILE = 'data/million-cities.gen.ts'

/** Below a million, but real enough that a player deserves to hear why it missed. */
const NOTABLE_POPULATION = 100_000
/** A metro's published point can sit well off the city's own. */
const SAME_NAME_KM = 60
const SAME_PLACE_KM = 12

/** Territories with cities a player will name, filed under their sovereign. */
const SOVEREIGNS: Record<string, ISOCountryCode> = { HK: 'CN', MO: 'CN', PR: 'US' }
const UN_TERRITORIES: Record<string, string> = {
  '344': 'HK',
  '446': 'MO',
  '630': 'PR',
}

/**
 * Metros past a million by their own country's statistics that neither global
 * table counts as one agglomeration.
 */
const NATIONAL_METROS: Partial<Record<ISOCountryCode, string[]>> = {
  DE: ['Hannover', 'Nuremberg'],
  ES: ['Bilbao', 'Málaga'],
  GB: ['Liverpool', 'Newcastle upon Tyne'],
  GR: ['Thessaloníki'],
  IT: ['Palermo'],
  JM: ['Kingston'],
  LK: ['Colombo'],
  PL: ['Gdańsk', 'Kraków'],
  SE: ['Gothenburg'],
}

interface Metro {
  code: string
  names: string[]
  /** Finds the row, but names nothing on its own ("Port" of Port-au-Prince). */
  hint?: string
  lat: number
  lng: number
  population: number
}

const key = (name: string) => normalizeAnswer(name, { suffixes: ['city'] })

const wupMetros = (): Metro[] => {
  const [, ...rows] = parseCSV(readFileSync(WUP_FILE, 'utf8'))
  return rows.flatMap(([m49, country, raw, lat, lng, thousands]) => {
    if (!raw) return []
    const code = UN_TERRITORIES[m49!] ?? resolveUnLocation(country!)
    if (!code) {
      console.warn(`WUP: no country for ${raw} (${country})`)
      return []
    }
    // "Al-Basrah (Basra)" carries the English name in brackets; "Taizhou,
    // Jiangsu" a province; "Nashville-Davidson" a merged neighbour.
    const bracketed = /\(([^)]+)\)/.exec(raw)?.[1]
    const plain = raw
      .replace(' M.M.A.', '')
      .replace(/\s*\(.*$/, '')
      .replace(/,.*$/, '')
      .trim()
    const names = [bracketed, plain].filter((name): name is string => !!name)
    return [
      {
        code,
        names,
        hint: plain.split('-')[0],
        lat: Number(lat),
        lng: Number(lng),
        population: Number(thousands) * 1000,
      },
    ]
  })
}

const naturalEarthMetros = async (): Promise<Metro[]> => {
  const cacheFile = `${NE_CACHE_DIR}/${NE_FILE}_${NE_TAG}.geojson`
  if (!existsSync(cacheFile)) {
    console.info(`Downloading ${NE_URL}`)
    const response = await fetch(NE_URL)
    if (!response.ok) throw new Error(`Natural Earth download failed: ${response.status}`)
    mkdirSync(NE_CACHE_DIR, { recursive: true })
    writeFileSync(cacheFile, await response.text())
  }
  const { features } = JSON.parse(readFileSync(cacheFile, 'utf8')) as {
    features: {
      properties: {
        name: string
        iso_a2: string
        pop_max: number
        latitude: number
        longitude: number
      }
    }[]
  }
  return features
    .map(({ properties }) => properties)
    .filter(place => place.pop_max >= MEGACITY_MINIMUM_POPULATION)
    .map(place => ({
      code: place.iso_a2,
      names: [place.name.replace(/\s+/g, ' ').replace(/^Ft\. /, 'Fort ')],
      lat: place.latitude,
      lng: place.longitude,
      population: place.pop_max,
    }))
}

const distanceKm = (metro: Metro, row: DumpRow) =>
  haversineKm({ lat: metro.lat, lng: metro.lng }, { lat: row.lat, lng: row.lng })

/** The gazetteer row a metro is named for: by name nearby, else the biggest place at its point. */
const rowFor = (metro: Metro, rows: DumpRow[]): { row: DumpRow; named: boolean } | undefined => {
  const wanted = new Set([...metro.names, metro.hint ?? ''].map(key).filter(Boolean))
  const near = rows
    .filter(row => distanceKm(metro, row) <= SAME_NAME_KM)
    .sort((a, b) => b.population - a.population)
  const named =
    near.find(row => wanted.has(key(row.name)) || wanted.has(key(row.ascii))) ??
    near.find(row => row.alternatenames.split(',').some(name => wanted.has(key(name))))
  if (named) return { row: named, named: true }
  const [closest] = near.filter(row => distanceKm(metro, row) <= SAME_PLACE_KM)
  return closest && { row: closest, named: false }
}

const createMillionCitiesFile = async () => {
  const playable = new Set<string>([...ISOCountryCodes, ...Object.keys(SOVEREIGNS)])
  const byCountry = new Map<string, DumpRow[]>()
  for (const row of await dumpRows()) {
    if (!playable.has(row.countryCode)) continue
    const rows = byCountry.get(row.countryCode) ?? []
    rows.push(row)
    byCountry.set(row.countryCode, rows)
  }

  const picked = new Map<DumpRow, Set<string>>()
  const size = new Map<DumpRow, number>()
  for (const rows of byCountry.values()) {
    for (const row of rows) {
      if (row.population >= MEGACITY_MINIMUM_POPULATION) picked.set(row, new Set())
    }
  }
  for (const metro of [...wupMetros(), ...(await naturalEarthMetros())]) {
    const match = rowFor(metro, byCountry.get(metro.code) ?? [])
    if (!match) {
      if (playable.has(metro.code))
        console.warn(`No gazetteer row for ${metro.names[0]} (${metro.code})`)
      continue
    }
    if (!match.named) {
      console.warn(`${metro.names[0]} (${metro.code}) taken as ${match.row.name}`)
    }
    const names = picked.get(match.row) ?? new Set()
    // A hyphenated metro name lists its suburbs, never another name for the city.
    for (const name of metro.names) if (!name.includes('-')) names.add(name)
    picked.set(match.row, names)
    size.set(match.row, Math.max(size.get(match.row) ?? 0, metro.population))
  }

  for (const [code, names] of Object.entries(NATIONAL_METROS)) {
    for (const name of names) {
      const row = byCountry
        .get(code)
        ?.find(({ name: own, ascii }) => [own, ascii].some(spelling => key(spelling) === key(name)))
      if (!row) throw new Error(`No gazetteer row for ${name} (${code})`)
      if (!picked.has(row)) picked.set(row, new Set())
    }
  }

  const reach = (row: DumpRow) => Math.max(row.population, size.get(row) ?? 0)
  const ranked = [...picked].sort(([a], [b]) => reach(b) - reach(a))
  const listed: MillionCity[] = ranked.map(([row, metroNames]) => {
    const country = SOVEREIGNS[row.countryCode] ?? (row.countryCode as ISOCountryCode)
    const found = new Set([row.name, ...metroNames].map(key))
    // The curated tables are keyed by the English name, which leads: Mecca, not Makkah.
    const curated = [CITY_ENDONYMS, CITY_OTHER_NAMES]
      .flatMap(table => Object.entries(table[country] ?? {}))
      .filter(([english, others]) => [english, ...others].some(name => found.has(key(name))))
    const name = curated[0]?.[0] ?? row.name
    const seen = new Set([key(name)])
    const known = [...curated.flat(2), row.name, ...metroNames].filter(other => {
      if (seen.has(key(other))) return false
      seen.add(key(other))
      return true
    })
    const alt = typeableVariants(row.alternatenames, row.name, row.ascii).filter(
      other => !seen.has(key(other))
    )
    return { country, name, known, alt }
  })

  // Two Suzhous in one country are one answer; the bigger holds the word.
  const words = new Set<string>()
  const cities = listed.filter(({ country, name }) => {
    const word = `${country}:${key(name)}`
    return !words.has(word) && !!words.add(word)
  })

  // A variant that is another city's own name ("rome" on Lomé's row) is not a spelling of this one.
  const own = new Set(cities.flatMap(city => [city.name, ...city.known].map(key)))
  for (const city of cities) city.alt = city.alt.filter(name => !own.has(key(name)))

  const smaller = [
    ...new Set(
      [...byCountry.values()]
        .flat()
        .filter(row => row.population >= NOTABLE_POPULATION && !own.has(key(row.name)))
        .map(row => row.name)
    ),
  ].sort((a, b) => a.localeCompare(b))

  writeFileSync(
    OUTPUT_FILE,
    `// Generated by generators/vendors/geonames/create-million-cities.ts — do not edit by hand.
// Sources: GeoNames cities15000 (CC-BY 4.0), UN World Urbanization Prospects 2018
// (CC BY 3.0 IGO), Natural Earth 10m populated places (public domain).
import type { MillionCity } from '~~/types/place-names.types'

/** Biggest first. */
export const MILLION_CITIES: MillionCity[] = ${jsonParseLiteral(cities)}

/** Real cities below the line — named only to tell a player why one missed. */
export const SMALLER_CITIES: string[] = ${jsonParseLiteral(smaller)}
`
  )
  console.info(`${OUTPUT_FILE}: ${cities.length} cities, ${smaller.length} below the line`)
}

await createMillionCitiesFile()
