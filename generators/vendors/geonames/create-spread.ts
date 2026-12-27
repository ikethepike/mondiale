import { writeFileSync } from 'fs'
import { geoRobinson } from 'd3-geo-projection'
import { COUNTRIES } from '../../../data/countries.gen'
import { ISOCountryCodes } from '../../../data/iso-codes.gen'
import { MAP_PATHS, MAP_PROJECTION } from '../../../data/map.gen'
import { parsePolygons, ringContains } from '../../../lib/outline'
import type { ISOCountryCode } from '../../../types/geography.types'
import type { CountrySpread, SpreadPoint } from '../../../types/spread.types'
import { jsonParseLiteral } from '../../lib/emit'
import { readGeonamesCities } from './dump'

/**
 * Where a country's people and its land sit on the map, for Halve the World:
 * towns pooled onto a coarse grid and weighted by the people in them, and land
 * points at one true-area pitch — so a line across a country can weigh both
 * sides of it. Weights only ever divide a country's own total.
 */
const OUTPUT_FILE = 'data/spread.gen.ts'
/** Map units a town cell spans. */
const CELL = 3
const KM_PER_DEGREE = 111.2
/** One land point stands for a square this many km across… */
const LAND_STEP_KM = 115
/** …or finer, so a small country still gets about this many. */
const MINIMUM_LAND_POINTS = 14

const projection = geoRobinson().scale(MAP_PROJECTION.scale).translate(MAP_PROJECTION.translate)
const project = (lng: number, lat: number): [number, number] => {
  const point = projection([lng, lat])
  if (!point) throw new Error(`Unprojectable point: ${lat}, ${lng}`)
  return point
}
const round = (value: number) => Math.round(value * 10) / 10

const townPoints = async (): Promise<Map<string, SpreadPoint[]>> => {
  const cells = new Map<string, Map<string, { x: number; y: number; people: number }>>()
  for (const city of await readGeonamesCities()) {
    const [x, y] = project(city.lng, city.lat)
    const key = `${Math.floor(x / CELL)}|${Math.floor(y / CELL)}`
    const country = cells.get(city.countryCode) ?? new Map()
    const cell = country.get(key) ?? { x: 0, y: 0, people: 0 }
    country.set(key, {
      x: cell.x + x * city.population,
      y: cell.y + y * city.population,
      people: cell.people + city.population,
    })
    cells.set(city.countryCode, country)
  }
  return new Map(
    [...cells].map(([isoCode, country]) => [
      isoCode,
      [...country.values()].map(({ x, y, people }): SpreadPoint => [
        round(x / people),
        round(y / people),
        Math.max(1, Math.round(people / 1000)),
      ]),
    ])
  )
}

const landPoints = (isoCode: ISOCountryCode): SpreadPoint[] => {
  const rings = parsePolygons(MAP_PATHS[isoCode] ?? '').map(ring => ({
    ring,
    left: Math.min(...ring.map(([x]) => x)),
    right: Math.max(...ring.map(([x]) => x)),
    top: Math.min(...ring.map(([, y]) => y)),
    bottom: Math.max(...ring.map(([, y]) => y)),
  }))
  const { land, total } = COUNTRIES[isoCode].geography.area
  // The larger of the two: Chad's and Niger's totals lost their "million".
  const area = Math.max(land?.amount ?? 0, total?.amount ?? 0)
  const stepKm = Math.min(LAND_STEP_KM, Math.sqrt(area / MINIMUM_LAND_POINTS))
  const latStep = stepKm / KM_PER_DEGREE
  const points = new Map<string, SpreadPoint>()
  const visited = new Set<string>()
  for (let row = Math.ceil(-60 / latStep); row * latStep < 84; row++) {
    const lat = (row + 0.5) * latStep
    const [meridianX, y] = project(0, lat)
    const crossed = rings.filter(({ top, bottom }) => y >= top && y <= bottom)
    if (!crossed.length) continue
    const unitsPerDegree = project(1, lat)[0] - meridianX
    const lngStep = stepKm / (KM_PER_DEGREE * Math.cos((lat * Math.PI) / 180))
    for (const { left, right } of crossed) {
      const first = Math.floor((left - meridianX) / unitsPerDegree / lngStep)
      const last = Math.ceil((right - meridianX) / unitsPerDegree / lngStep)
      for (let column = first; column <= last; column++) {
        const key = `${row}|${column}`
        if (visited.has(key)) continue
        visited.add(key)
        const x = meridianX + column * lngStep * unitsPerDegree
        const around = crossed.filter(
          ({ ring, left, right }) => x >= left && x <= right && ringContains(ring, [x, y])
        )
        // Even-odd across the rings, so an enclave's hole stays a hole.
        if (around.length % 2 === 1) points.set(key, [round(x), round(y), 1])
      }
    }
  }
  if (points.size) return [...points.values()]
  // Smaller than the map can resolve: the country is one dot.
  const [speck] = rings
  if (!speck) throw new Error(`No outline for ${isoCode}`)
  return [[round((speck.left + speck.right) / 2), round((speck.top + speck.bottom) / 2), 1]]
}

const createSpreadFile = async () => {
  const towns = await townPoints()
  const spread = Object.fromEntries(
    ISOCountryCodes.map((isoCode): [string, CountrySpread] => {
      const land = landPoints(isoCode)
      return [isoCode, { towns: towns.get(isoCode) ?? land, land }]
    })
  )
  const count = (key: keyof CountrySpread) =>
    Object.values(spread).reduce((sum, country) => sum + country[key].length, 0)

  writeFileSync(
    OUTPUT_FILE,
    `// Generated by generators/vendors/geonames/create-spread.ts — do not edit by hand.
// Sources: GeoNames cities15000 dump (CC-BY 4.0, geonames.org); land sampled from data/map.gen.ts.
import type { CountrySpread } from '~~/types/spread.types'
import type { ISOCountryCode } from '~~/types/geography.types'

export const SPREAD: Record<ISOCountryCode, CountrySpread> = ${jsonParseLiteral(spread)}
`
  )
  console.info(`Wrote ${OUTPUT_FILE}: ${count('towns')} town cells, ${count('land')} land points`)
}

createSpreadFile()
