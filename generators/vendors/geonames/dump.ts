import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { strFromU8, unzipSync } from 'fflate'
import { editDistance } from '../../../lib/strings'

/** The GeoNames cities15000 dump (CC-BY 4.0), shared by every generator reading it. */
const DUMP_URL = 'https://download.geonames.org/export/dump/cities15000.zip'
export const CACHE_DIR = 'generators/vendors/geonames/.cache'
const CACHE_FILE = `${CACHE_DIR}/cities15000.zip`
export const MAX_ALT_NAMES = 8

const fetchDump = async (): Promise<Uint8Array> => {
  if (existsSync(CACHE_FILE)) {
    console.info(`Using cached GeoNames dump: ${CACHE_FILE}`)
    return new Uint8Array(readFileSync(CACHE_FILE))
  }
  console.info(`Downloading ${DUMP_URL}`)
  const response = await fetch(DUMP_URL)
  if (!response.ok) {
    throw new Error(`Failed to download GeoNames dump (${response.status}): ${DUMP_URL}`)
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  mkdirSync(CACHE_DIR, { recursive: true })
  writeFileSync(CACHE_FILE, bytes)
  return bytes
}

/** Vandalised rows: an invented Kashmiri city whose population is its own id. */
const BOGUS_ROWS = new Set(['1431383', '13734198'])

export interface DumpRow {
  geonameid: string
  name: string
  ascii: string
  /** Comma-separated, language-untagged. */
  alternatenames: string
  lat: number
  lng: number
  countryCode: string
  population: number
}

export const dumpRows = async (): Promise<DumpRow[]> => {
  const archive = unzipSync(await fetchDump())
  const entry = Object.keys(archive).find(name => name.endsWith('.txt'))
  if (!entry) throw new Error('No .txt entry in GeoNames archive')

  return strFromU8(archive[entry]!)
    .split('\n')
    .flatMap(line => {
      // GeoNames dump columns: 0 geonameid, 1 name, 2 asciiname,
      // 3 alternatenames, 4 lat, 5 lng, 6 feature class, 7 feature code,
      // 8 country code, 14 population
      const cells = line.split('\t')
      const [geonameid, name, ascii, alternatenames, lat, lng, featureClass, featureCode] = cells
      const countryCode = cells[8]
      const population = Number(cells[14])
      if (featureClass !== 'P' || !name || !countryCode || !geonameid) return []
      if (BOGUS_ROWS.has(geonameid)) return []
      // Sections of cities (PPLX — Södermalm), abandoned/destroyed/historical
      // places: not cities in their own right
      if (['PPLX', 'PPLQ', 'PPLW', 'PPLH'].includes(featureCode ?? '')) return []
      if (!Number.isFinite(population) || population <= 0) return []
      return [
        {
          geonameid,
          name,
          ascii: ascii ?? '',
          alternatenames: alternatenames ?? '',
          lat: Number(lat),
          lng: Number(lng),
          countryCode,
          population,
        },
      ]
    })
}

/** Mirror of the client's matcher normalization: case + diacritics folded. */
const normalized = (value: string): string =>
  value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/**
 * Keep variants a player could plausibly type. GeoNames' alternatenames mixes
 * local spellings ("München") with transliteration junk and airport codes;
 * closeness to the canonical name is the best available signal for the local
 * spellings, since the language of each variant isn't in this dump.
 */
export const typeableVariants = (
  alternatenames: string,
  canonical: string,
  ascii: string
): string[] => {
  // Dedupe on the normalized form — a variant that folds to an already-kept
  // spelling adds nothing to matching
  const seen = new Set([normalized(canonical), normalized(ascii)])
  const candidates: { variant: string; score: number }[] = []
  const reference = normalized(canonical)
  for (const raw of alternatenames.split(',')) {
    const variant = raw.trim()
    if (!variant || variant.length > 30 || seen.has(normalized(variant))) continue
    // Latin letters (with diacritics), spaces, hyphens and apostrophes only —
    // and no all-caps airport/station codes
    if (!/^[a-zA-ZÀ-ɏ' -]+$/.test(variant) || /^[A-Z]{2,4}$/.test(variant)) continue
    seen.add(normalized(variant))
    // Diacritic-bearing variants are usually the LOCAL spelling ("München",
    // "Kraków") — the ones worth keeping — so they outrank plain
    // transliteration noise at similar distance
    const hasDiacritics = normalized(variant) !== variant.toLowerCase()
    candidates.push({
      variant,
      score: editDistance(normalized(variant), reference) - (hasDiacritics ? 1.5 : 0),
    })
  }
  const ranked = candidates
    .sort((a, b) => a.score - b.score)
    .slice(0, MAX_ALT_NAMES)
    .map(candidate => candidate.variant)
  return ascii && normalized(ascii) !== normalized(canonical)
    ? [ascii, ...ranked].slice(0, MAX_ALT_NAMES)
    : ranked
}
