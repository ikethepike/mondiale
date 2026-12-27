import { sample, sampleMany } from '~~/lib/arrays'
import {
  type Attribution,
  attributionFor,
  datasetAttribution,
  dedupeAttributions,
} from '~~/lib/attribution'
import { regionsForVariant } from '~~/lib/board-regions'
import { compassLabel, type MapBox, pointInBox, unionBox, WORLD_BOX } from '~~/lib/geo'
import { clamp01 } from '~~/lib/number'
import type { OutlinePoint } from '~~/lib/outline'
import { taperScore } from '~~/lib/scoring'
import { listJoin } from '~~/lib/strings'
import { getValueByAccessorID } from '~~/lib/values'
import { boardLabel, homeVariant } from '~~/lib/variant'
import { ISOCountryCodes } from '~~/data/iso-codes.gen'
import type { HalveChallenge } from '~~/types/challenges/group-modes.type'
import type { GroupChallengeAccessorId } from '~~/types/challenges/group-challenge.type'
import {
  boardRegions,
  type GameDifficulty,
  type GameRules,
  type GameVariant,
} from '~~/types/game.types'
import type { ISOCountryCode } from '~~/types/geography.types'
import type { HalveLine, HalveStat } from '~~/types/halve.types'
import type { CountrySpread, SpreadPoint } from '~~/types/spread.types'

/**
 * Halve the World: one straight line across a region, scored by how evenly it
 * splits a total. Dealer, view, grader, bot and reveal all weigh a line here.
 */

const amountOf = (isoCode: ISOCountryCode, accessorId: GroupChallengeAccessorId): number =>
  getValueByAccessorID(isoCode, accessorId)?.amount ?? 0

/** South Sudan's land and the Vatican's total are blank or zero, so each backstops the other. */
export const landArea = (isoCode: ISOCountryCode): number =>
  amountOf(isoCode, 'geography.area.land') || amountOf(isoCode, 'geography.area.total')

interface HalveStatSpec {
  /** "Halve the …" */
  noun: string
  label: string
  accessorId: GroupChallengeAccessorId
  /** Which of a country's points its total is shared over. */
  spread: keyof CountrySpread
  total: (isoCode: ISOCountryCode) => number
  /** How a country the line cuts through is shared out. */
  method: string
}

export const HALVE_STATS: Record<HalveStat, HalveStatSpec> = {
  people: {
    noun: 'people',
    label: 'People',
    accessorId: 'people.population',
    spread: 'towns',
    total: isoCode => amountOf(isoCode, 'people.population'),
    method: 'Each country’s people are placed by the size of its towns.',
  },
  money: {
    noun: 'money',
    label: 'Money',
    accessorId: 'economics.gdpTotal',
    spread: 'towns',
    total: isoCode => amountOf(isoCode, 'economics.gdpTotal'),
    method: 'An estimate: each country’s GDP is shared among its towns by size.',
  },
  land: {
    noun: 'land',
    label: 'Land',
    accessorId: 'geography.area.land',
    spread: 'land',
    total: landArea,
    method: 'True area, not the size a flat map makes it look.',
  },
  forest: {
    noun: 'forest',
    label: 'Forest',
    accessorId: 'geography.area.forested',
    spread: 'land',
    total: isoCode => (landArea(isoCode) * amountOf(isoCode, 'geography.area.forested')) / 100,
    method: 'An estimate: each country’s forest is spread evenly over its land.',
  },
}

/** Off-centre share that still pays in full, and the one that pays nothing. */
export const HALVE_TUNING: Record<GameDifficulty, { perfect: number; zero: number }> = {
  easy: { perfect: 0.02, zero: 0.18 },
  normal: { perfect: 0.015, zero: 0.13 },
  hard: { perfect: 0.015, zero: 0.11 },
}

const HALVE_BASE_SECONDS = 20
const HALVE_SECONDS_PER_CUT = 20
export const halveSeconds = (cuts: number): number =>
  HALVE_BASE_SECONDS + cuts * HALVE_SECONDS_PER_CUT

/** Two halves of a pair this alike would ask the same question twice. */
const isTooAlike = (pair: readonly HalveStat[]) => pair.includes('land') && pair.includes('forest')

/**
 * Which region, and what each line must halve. Below hard: two lines, a stat
 * each. Hard: one line for both, which always exists (the ham sandwich theorem).
 */
export const pickHalve = (
  { difficulty, regions }: Pick<GameRules, 'difficulty' | 'regions'>,
  random: () => number = Math.random
): Pick<HalveChallenge, 'region' | 'cuts'> => {
  const pool: GameVariant[] = regions.length ? [...regions] : [...boardRegions, 'world']
  const region = sample(pool, random)!
  const stats = Object.keys(HALVE_STATS) as HalveStat[]
  const first = difficulty === 'easy' ? 'people' : sample(stats, random)!
  const [second] = sampleMany(
    stats.filter(stat => stat !== first && !isTooAlike([first, stat])),
    1,
    random
  )
  return { region, cuts: difficulty === 'hard' ? [[first, second!]] : [[first], [second!]] }
}

/** Russia straddles Europe and Asia, so it only counts on the whole world. */
export const halveCountries = (region: GameVariant): ISOCountryCode[] =>
  region === 'world'
    ? [...ISOCountryCodes]
    : ISOCountryCodes.filter(isoCode => isoCode !== 'RU' && homeVariant(isoCode) === region)

export const halveSkipsRussia = (region: GameVariant): boolean =>
  region === 'europe' || region === 'asia'

export const halveRegionLabel = (region: GameVariant): string =>
  boardLabel(regionsForVariant(region))

export const halveNouns = (stats: readonly HalveStat[]): string =>
  listJoin(stats.map(stat => `the ${HALVE_STATS[stat].noun}`))

/** "Halve Europe: the people, then the money". */
export const halveHeadline = ({ region, cuts }: Pick<HalveChallenge, 'region' | 'cuts'>): string =>
  `Halve ${halveRegionLabel(region)}: ${cuts.map(halveNouns).join(', then ')}`

/** A ring this much smaller than its country's largest never stretches the frame. */
const FRAME_RING_SHARE = 0.15
const FRAME_PAD = 0.04

export interface HalveScene {
  frame: MapBox
  countries: ISOCountryCode[]
  /** Each stat's total laid out as weighted points, summing to 1. */
  fields: Record<HalveStat, SpreadPoint[]>
}

const scenes = new Map<GameVariant, Promise<HalveScene>>()

/** The region's frame and fields. Its two datasets stay out of every static graph. */
export const loadHalveScene = (region: GameVariant): Promise<HalveScene> => {
  const cached = scenes.get(region)
  if (cached) return cached
  const scene = buildScene(region)
  scenes.set(region, scene)
  scene.catch(() => scenes.delete(region))
  return scene
}

const buildScene = async (region: GameVariant): Promise<HalveScene> => {
  const [{ SPREAD }, { MAP_REGIONS }] = await Promise.all([
    import('~~/data/spread.gen'),
    import('~~/data/map.gen'),
  ])
  const countries = halveCountries(region)
  const regionBoxes = MAP_REGIONS as unknown as Partial<Record<ISOCountryCode, MapBox[]>>
  const boxes = countries.flatMap(isoCode => {
    const rings = regionBoxes[isoCode] ?? []
    const size = ([, , width, height]: MapBox) => width * height
    const largest = Math.max(...rings.map(size))
    return rings.filter(ring => size(ring) >= largest * FRAME_RING_SHARE)
  })
  const [left, top, width, height] = unionBox(boxes)
  const pad = Math.max(width, height) * FRAME_PAD
  const frame: MapBox = [left - pad, top - pad, width + pad * 2, height + pad * 2]

  const field = (stat: HalveStat): SpreadPoint[] => {
    const { spread, total } = HALVE_STATS[stat]
    const weighted = countries.flatMap(isoCode => {
      const all = SPREAD[isoCode][spread]
      const inFrame = all.filter(([x, y]) => pointInBox({ x, y }, frame))
      const sum = inFrame.reduce((carry, [, , weight]) => carry + weight, 0)
      const share = total(isoCode) / (sum || 1)
      return inFrame.map(([x, y, weight]): SpreadPoint => [x, y, weight * share])
    })
    const sum = weighted.reduce((carry, [, , weight]) => carry + weight, 0)
    return weighted.map(([x, y, weight]) => [x, y, weight / sum])
  }

  return {
    frame,
    countries,
    fields: {
      people: field('people'),
      money: field('money'),
      land: field('land'),
      forest: field('forest'),
    },
  }
}

/** The same line, its ends ordered so the first side is always the western one. */
const oriented = ([a, b]: HalveLine): HalveLine =>
  a[1] < b[1] || (a[1] === b[1] && a[0] > b[0]) ? [a, b] : [b, a]

/** Unit vector pointing into the line's first side. */
const normalOf = (line: HalveLine): OutlinePoint => {
  const [a, b] = oriented(line)
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  return [-(b[1] - a[1]) / length, (b[0] - a[0]) / length]
}

export const onFirstSide = (line: HalveLine, x: number, y: number): boolean => {
  const [nx, ny] = normalOf(line)
  return (x - line[0][0]) * nx + (y - line[0][1]) * ny > 0
}

/** Each point stands for the few map units around it, so a line can cut through one. */
const POINT_REACH = 3

/** How far each point sits along the line's normal. */
const reachesAlong = (field: readonly SpreadPoint[], [nx, ny]: OutlinePoint): Float64Array =>
  Float64Array.from(field, ([x, y]) => x * nx + y * ny)

const shareBeyond = (
  field: readonly SpreadPoint[],
  reaches: Float64Array,
  offset: number
): number => {
  let sum = 0
  for (let index = 0; index < reaches.length; index++) {
    sum += field[index]![2] * clamp01((reaches[index]! - offset) / (POINT_REACH * 2) + 0.5)
  }
  return clamp01(sum)
}

/** How much of the total falls on the line's first side, 0..1. */
export const halveShare = (field: readonly SpreadPoint[], line: HalveLine): number => {
  const normal = normalOf(line)
  return shareBeyond(
    field,
    reachesAlong(field, normal),
    line[0][0] * normal[0] + line[0][1] * normal[1]
  )
}

/** What to call the two sides: "west" and "east", "north-west" and "south-east". */
export const halveSideNames = (line: HalveLine): [string, string] => {
  const [nx, ny] = normalOf(line)
  const bearing = ((Math.atan2(nx, -ny) * 180) / Math.PI + 360) % 360
  return [compassLabel(bearing), compassLabel((bearing + 180) % 360)]
}

const SLIDE_STEPS = 18

/** How far along the normal a line must sit to leave `share` of the total beyond it. */
const offsetHolding = (
  field: readonly SpreadPoint[],
  reaches: Float64Array,
  share: number
): number => {
  let low = Math.min(...reaches) - POINT_REACH
  let high = Math.max(...reaches) + POINT_REACH
  for (let step = 0; step < SLIDE_STEPS; step++) {
    const middle = (low + high) / 2
    if (shareBeyond(field, reaches, middle) > share) low = middle
    else high = middle
  }
  return (low + high) / 2
}

/** `line` slid sideways, keeping its slant, until its first side holds `share`. */
export const slideToShare = (
  field: readonly SpreadPoint[],
  line: HalveLine,
  share = 0.5
): HalveLine => {
  const normal = normalOf(line)
  const [nx, ny] = normal
  const shift =
    offsetHolding(field, reachesAlong(field, normal), share) - (line[0][0] * nx + line[0][1] * ny)
  return line.map(([x, y]) => [x + nx * shift, y + ny * shift]) as HalveLine
}

const TURN_STEPS = 12

/**
 * The line that halves both fields at once. Keep the first halved and turn the
 * line half a turn: its sides swap, so the second's lean flips sign on the way.
 */
export const halveBothLine = (
  first: readonly SpreadPoint[],
  second: readonly SpreadPoint[]
): HalveLine => {
  const halving = (angle: number) => {
    const normal: OutlinePoint = [Math.cos(angle), Math.sin(angle)]
    const offset = offsetHolding(first, reachesAlong(first, normal), 0.5)
    return { normal, offset, lean: shareBeyond(second, reachesAlong(second, normal), offset) - 0.5 }
  }
  let low = 0
  let high = Math.PI
  const startsHeavy = halving(low).lean > 0
  for (let step = 0; step < TURN_STEPS; step++) {
    const middle = (low + high) / 2
    if (halving(middle).lean > 0 === startsHeavy) low = middle
    else high = middle
  }
  const {
    normal: [nx, ny],
    offset,
  } = halving((low + high) / 2)
  return [
    [nx * offset, ny * offset],
    [nx * offset - ny * 100, ny * offset + nx * 100],
  ]
}

/** The line the reveal draws beside the player's: theirs slid true, or the one that halves both. */
export const halveIdealLine = (
  scene: HalveScene,
  stats: readonly HalveStat[],
  drawn: HalveLine | undefined
): HalveLine | undefined => {
  const [first, second] = stats
  if (!first) return undefined
  if (second) return halveBothLine(scene.fields[first], scene.fields[second])
  return drawn && slideToShare(scene.fields[first], drawn)
}

/** A tall phone letterboxes the world by several map heights, and a line may start out there. */
const LINE_SLACK = 10_000
export const HALVE_LINE_MINIMUM = 5

export const isHalveLine = (value: unknown): value is HalveLine =>
  Array.isArray(value) &&
  value.length === 2 &&
  value.every(
    point =>
      Array.isArray(point) &&
      point.length === 2 &&
      point.every(axis => typeof axis === 'number' && Number.isFinite(axis)) &&
      pointInBox({ x: point[0], y: point[1] }, [
        WORLD_BOX.x - LINE_SLACK,
        WORLD_BOX.y - LINE_SLACK,
        WORLD_BOX.width + LINE_SLACK * 2,
        WORLD_BOX.height + LINE_SLACK * 2,
      ])
  ) &&
  Math.hypot(value[1][0] - value[0][0], value[1][1] - value[0][1]) >= HALVE_LINE_MINIMUM

/** The submitted lines the round will grade: a leading run, one per cut. */
export const toHalveLines = (
  challenge: Pick<HalveChallenge, 'cuts'>,
  value: unknown
): HalveLine[] => {
  if (!Array.isArray(value)) return []
  const lines = value.slice(0, challenge.cuts.length)
  const broken = lines.findIndex(line => !isHalveLine(line))
  return broken < 0 ? lines : lines.slice(0, broken)
}

export interface HalveWeighing {
  /** Which of the round's lines this weighs. */
  cut: number
  stat: HalveStat
  line?: HalveLine
  /** The first side's share; absent when the line was never drawn. */
  share?: number
  scored: number
  maximum: number
}

/** Every total the round weighs, in play order, each worth an even slice of the pot. */
export const weighHalve = (
  challenge: HalveChallenge,
  difficulty: GameDifficulty,
  scene: HalveScene,
  lines: readonly HalveLine[]
): HalveWeighing[] => {
  const asked = challenge.cuts.flatMap((stats, cut) => stats.map(stat => ({ cut, stat })))
  const pot = Math.floor(challenge.maximumPoints / asked.length)
  const spare = challenge.maximumPoints % asked.length
  return asked.map(({ cut, stat }, index) => {
    const maximum = pot + (index < spare ? 1 : 0)
    const line = lines[cut]
    if (!line) return { cut, stat, scored: 0, maximum }
    const share = halveShare(scene.fields[stat], line)
    return {
      cut,
      stat,
      line,
      share,
      scored: taperScore({
        distance: Math.abs(share - 0.5),
        ...HALVE_TUNING[difficulty],
        maximumPoints: maximum,
      }),
      maximum,
    }
  })
}

export const scoreHalve = async (
  challenge: HalveChallenge,
  difficulty: GameDifficulty,
  lines: readonly HalveLine[]
): Promise<{ scored: number; maximum: number }> => {
  const weighings = weighHalve(challenge, difficulty, await loadHalveScene(challenge.region), lines)
  return {
    scored: weighings.reduce((sum, { scored }) => sum + scored, 0),
    maximum: challenge.maximumPoints,
  }
}

export interface HalveDot {
  x: number
  y: number
  /** The point the dot stands for — what decides its side. */
  from: OutlinePoint
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/** A field as `count` equal dots; those sharing a point fan out around it at `pitch`. */
export const halveDots = (
  field: readonly SpreadPoint[],
  count: number,
  pitch: number
): HalveDot[] => {
  const dots: HalveDot[] = []
  let owed = 0.5
  for (const [x, y, weight] of field) {
    owed += weight * count
    for (let index = 0; owed >= 1; index++, owed--) {
      const radius = pitch * Math.sqrt(index)
      dots.push({
        x: x + radius * Math.cos(index * GOLDEN_ANGLE),
        y: y + radius * Math.sin(index * GOLDEN_ANGLE),
        from: [x, y],
      })
    }
  }
  return dots
}

export const halveAttributions = (stats: readonly HalveStat[]): Attribution[] =>
  dedupeAttributions([
    ...stats.map(stat => attributionFor(HALVE_STATS[stat].accessorId)),
    ...datasetAttribution('spread'),
  ])
