import { describe, expect, it } from 'vitest'
import {
  HALVE_STATS,
  HALVE_TUNING,
  halveBothLine,
  halveCountries,
  halveDots,
  halveIdealLine,
  halveShare,
  halveSideNames,
  isHalveLine,
  loadHalveScene,
  pickHalve,
  scoreHalve,
  slideToShare,
  toHalveLines,
  weighHalve,
} from '~~/lib/halve'
import { seededRandom } from '~~/lib/random'
import type { HalveChallenge } from '~~/types/challenges/group-modes.type'
import { boardRegions, gameDifficulties, type GameVariant } from '~~/types/game.types'
import type { HalveLine, HalveStat } from '~~/types/halve.types'
import type { SpreadPoint } from '~~/types/spread.types'

const REGIONS: GameVariant[] = [...boardRegions, 'world']
const STATS = Object.keys(HALVE_STATS) as HalveStat[]
const MAX = 10

const SQUARE: SpreadPoint[] = [
  [0, 0, 0.1],
  [10, 0, 0.2],
  [0, 10, 0.3],
  [10, 10, 0.4],
]
const UPRIGHT: HalveLine = [
  [5, -5],
  [5, 20],
]

const slanted = (angle: number): HalveLine => [
  [0, 0],
  [Math.cos(angle) * 100, Math.sin(angle) * 100],
]
const challengeOf = (region: GameVariant, cuts: HalveStat[][]): HalveChallenge => ({
  _type: 'halve-challenge',
  region,
  cuts,
  durationSeconds: 60,
  maximumPoints: MAX,
})

describe('halveShare', () => {
  it('weighs the western side, whichever way the line was drawn', () => {
    expect(halveShare(SQUARE, UPRIGHT)).toBeCloseTo(0.4)
    expect(halveShare(SQUARE, [UPRIGHT[1], UPRIGHT[0]])).toBeCloseTo(0.4)
    expect(halveSideNames(UPRIGHT)).toEqual(['west', 'east'])
    expect(halveSideNames([UPRIGHT[1], UPRIGHT[0]])).toEqual(['west', 'east'])
  })

  it('names a level line north and south, matching what it weighs', () => {
    const level: HalveLine = [
      [-5, 5],
      [20, 5],
    ]
    const [first] = halveSideNames(level)
    expect(halveShare(SQUARE, level)).toBeCloseTo(first === 'north' ? 0.3 : 0.7)
  })
})

describe('the regions', () => {
  it('counts every country once across the continental boards, Russia only on the world', () => {
    const counted = boardRegions.flatMap(halveCountries)
    expect(new Set(counted).size).toBe(counted.length)
    expect(counted).not.toContain('RU')
    expect(halveCountries('world')).toContain('RU')
  })

  it.each(REGIONS)('%s: every total resolves, and any slant can be slid even', async region => {
    const scene = await loadHalveScene(region)
    for (const stat of STATS) {
      const field = scene.fields[stat]
      expect(field.reduce((sum, [, , weight]) => sum + weight, 0)).toBeCloseTo(1)
      expect(field.every(point => point.every(Number.isFinite))).toBe(true)
      for (const angle of [0, 0.7, 1.5, 2.4]) {
        const share = halveShare(field, slideToShare(field, slanted(angle)))
        expect(share, `${stat} at ${angle}`).toBeCloseTo(0.5, 3)
      }
    }
  })

  it.each(REGIONS)('%s: one line halves any pair, inside hard full marks', async region => {
    const { fields } = await loadHalveScene(region)
    for (const [first, second] of [
      ['people', 'money'],
      ['people', 'land'],
      ['money', 'forest'],
    ] as const) {
      const line = halveBothLine(fields[first], fields[second])
      for (const stat of [first, second]) {
        expect(Math.abs(halveShare(fields[stat], line) - 0.5)).toBeLessThan(
          HALVE_TUNING.hard.perfect
        )
      }
    }
  })
})

describe('the land field', () => {
  it('weighs true area: Canada outweighs Brazil but never doubles it', async () => {
    const { SPREAD } = await import('~~/data/spread.gen')
    const ratio = SPREAD.CA.land.length / SPREAD.BR.land.length
    expect(ratio).toBeGreaterThan(1)
    expect(ratio).toBeLessThan(1.4)
  })
})

describe('pickHalve', () => {
  it('deals a line each below hard, and one line for both on hard', () => {
    const random = seededRandom(7)
    for (const difficulty of gameDifficulties) {
      for (let deal = 0; deal < 80; deal++) {
        const { cuts, region } = pickHalve({ difficulty, regions: ['africa', 'europe'] }, random)
        const stats = cuts.flat()
        expect(['africa', 'europe']).toContain(region)
        expect(cuts).toHaveLength(difficulty === 'hard' ? 1 : 2)
        expect(new Set(stats).size).toBe(2)
        expect(stats.includes('land') && stats.includes('forest')).toBe(false)
        if (difficulty === 'easy') expect(stats[0]).toBe('people')
      }
    }
  })
})

describe('scoring', () => {
  it('pays the full pot for even lines and nothing for none', async () => {
    const challenge = challengeOf('africa', [['people'], ['money']])
    const { fields } = await loadHalveScene('africa')
    const even = [slideToShare(fields.people, slanted(1)), slideToShare(fields.money, slanted(2))]
    expect((await scoreHalve(challenge, 'normal', even)).scored).toBe(MAX)
    expect((await scoreHalve(challenge, 'normal', even.slice(0, 1))).scored).toBe(MAX / 2)
    expect((await scoreHalve(challenge, 'normal', [])).scored).toBe(0)
  })

  it('splits an odd pot without losing a point', async () => {
    const scene = await loadHalveScene('europe')
    const weighings = weighHalve(
      { ...challengeOf('europe', [['people', 'land']]), maximumPoints: 9 },
      'hard',
      scene,
      []
    )
    expect(weighings.map(({ maximum }) => maximum)).toEqual([5, 4])
  })

  it('never pays a line ruled blindly through the middle of the map well', async () => {
    const paid: number[] = []
    for (const region of REGIONS) {
      const scene = await loadHalveScene(region)
      const [x, y, width, height] = scene.frame
      const upright: HalveLine = [
        [x + width / 2, y],
        [x + width / 2, y + height],
      ]
      const level: HalveLine = [
        [x, y + height / 2],
        [x + width, y + height / 2],
      ]
      for (const stat of STATS) {
        for (const middle of [upright, level]) {
          const [weighing] = weighHalve(challengeOf(region, [[stat]]), 'normal', scene, [middle])
          paid.push(weighing!.scored / MAX)
        }
      }
    }
    expect(paid.reduce((sum, share) => sum + share, 0) / paid.length).toBeLessThan(0.4)
  })
})

describe('wire lines', () => {
  it('refuses anything but two finite, separate points near the map', () => {
    expect(isHalveLine(UPRIGHT)).toBe(true)
    for (const bad of [
      undefined,
      [],
      [[1, 2]],
      [
        [1, 2],
        [1, 2],
      ],
      [
        [1, NaN],
        [9, 90],
      ],
      [
        [1, 2],
        [9e9, 2],
      ],
    ]) {
      expect(isHalveLine(bad)).toBe(false)
    }
  })

  it('takes a line drawn in the empty band around the map on a tall phone', () => {
    expect(
      isHalveLine([
        [889, -2400],
        [1102, 3400],
      ])
    ).toBe(true)
  })

  it('grades only the leading run of good lines, never more than were asked for', () => {
    const challenge = challengeOf('europe', [['people'], ['money']])
    expect(toHalveLines(challenge, [UPRIGHT, UPRIGHT, UPRIGHT])).toHaveLength(2)
    expect(toHalveLines(challenge, ['junk', UPRIGHT])).toHaveLength(0)
    expect(toHalveLines(challenge, 'junk')).toHaveLength(0)
  })
})

describe('the reveal', () => {
  it('draws the asked-for number of equal dots', async () => {
    const { fields } = await loadHalveScene('asia')
    expect(Math.abs(halveDots(fields.people, 900, 1).length - 900)).toBeLessThanOrEqual(1)
  })

  it('has an even line to show on hard even when none was drawn', async () => {
    const scene = await loadHalveScene('africa')
    expect(halveIdealLine(scene, ['people', 'money'], undefined)).toBeDefined()
    expect(halveIdealLine(scene, ['people'], undefined)).toBeUndefined()
  })
})
