import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { strFromU8, unzipSync } from 'fflate'

const DUMP_URL = 'https://download.geonames.org/export/dump/cities15000.zip'
export const CACHE_DIR = 'generators/vendors/geonames/.cache'
const CACHE_FILE = `${CACHE_DIR}/cities15000.zip`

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

export interface GeonamesCity {
  geonameid: string
  name: string
  ascii: string
  alternatenames: string
  lat: number
  lng: number
  countryCode: string
  population: number
}

/** Sections of cities (PPLX — Södermalm) and abandoned, destroyed or
 *  historical places: not cities in their own right. */
const NOT_A_CITY = new Set(['PPLX', 'PPLQ', 'PPLW', 'PPLH'])

/** Every populated place in the dump that is a city of its own. */
export const readGeonamesCities = async (): Promise<GeonamesCity[]> => {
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
      if (NOT_A_CITY.has(featureCode ?? '')) return []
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
