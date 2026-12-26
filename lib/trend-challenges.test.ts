import { afterEach, describe, expect, it } from 'vitest'
import { getIndividualChallenge, getRoundChallenge, scoreTrendRace } from '~~/lib/challenges'
import { testSeat } from '~~/lib/events/server/test-seat'
import { readTrend, relativeGap } from '~~/lib/trends'
import { TRENDS } from '~~/lib/trends-data'
import type { TrendRaceChallenge } from '~~/types/challenges/group-modes.type'
import type { Game, GameDifficulty } from '~~/types/game.types'

const game = (difficulty: GameDifficulty, overrides?: object): Game =>
  ({
    regions: [],
    difficulty,
    rounds: [{}],
    players: { a: testSeat('a') },
    ...(overrides ? { challengeOverrides: overrides } : {}),
  }) as unknown as Game

afterEach(() => {
  delete process.env.FORCE_INDIVIDUAL_VARIANT
  delete process.env.FORCE_ROUND_TYPE
})

describe('dealTrendDuels (via getIndividualChallenge)', () => {
  it('deals a streak of one-riser-one-faller duels, fresh countries and metrics', async () => {
    process.env.FORCE_INDIVIDUAL_VARIANT = 'trend-duel'
    const streaks: { [difficulty in GameDifficulty]: number } = { easy: 3, normal: 4, hard: 5 }

    for (const [difficulty, expected] of Object.entries(streaks)) {
      const dealt = await getIndividualChallenge({
        accessorId: 'capital.name',
        difficulty: difficulty as GameDifficulty,
        regions: [],
      })
      const duels = dealt.trendDuels
      expect(duels).toHaveLength(expected)

      const used = new Set<string>()
      const metrics = new Set<string>()
      for (const duel of duels!) {
        const directions = [duel.a, duel.b].map(
          isoCode => readTrend(TRENDS[isoCode]?.[duel.metric], duel.metric)?.direction
        )
        expect(directions.sort()).toEqual(['falling', 'rising'])
        expect(used.has(duel.a) || used.has(duel.b)).toBe(false)
        used.add(duel.a)
        used.add(duel.b)
        expect(metrics.has(duel.metric)).toBe(false)
        metrics.add(duel.metric)
      }
    }
  })

  it('refuses to deal when the trends group is toggled off', async () => {
    process.env.FORCE_INDIVIDUAL_VARIANT = 'trend-duel'
    const dealt = await getIndividualChallenge({
      accessorId: 'capital.name',
      difficulty: 'normal',
      regions: [],
      challengeOverrides: { trends: false },
    })
    expect(dealt.trendDuels).toBeUndefined()
    expect(dealt.variant).toBe('find')
  })
})

describe('dealTrajectoryMatch (via getIndividualChallenge)', () => {
  it('deals a decisive mystery country among its options, sized by difficulty', async () => {
    process.env.FORCE_INDIVIDUAL_VARIANT = 'trajectory-match'
    const optionCounts: { [difficulty in GameDifficulty]: number } = { easy: 3, normal: 4, hard: 5 }

    for (const [difficulty, expected] of Object.entries(optionCounts)) {
      const dealt = await getIndividualChallenge({
        accessorId: 'isoCode',
        difficulty: difficulty as GameDifficulty,
        regions: [],
      })
      const trajectory = dealt.trajectory
      expect(trajectory).toBeDefined()
      expect(trajectory!.options).toHaveLength(expected)
      expect(trajectory!.options).toContain(dealt.country)
      expect(trajectory!.valuesHint).toBe(difficulty !== 'hard')

      const reading = readTrend(TRENDS[dealt.country]?.[trajectory!.metric], trajectory!.metric)
      expect(reading).toBeDefined()
      expect(reading!.direction).not.toBe('flat')
    }
  })

  it('deals decoys that run the other way and end a difficulty-scaled gap apart', async () => {
    process.env.FORCE_INDIVIDUAL_VARIANT = 'trajectory-match'
    const separations: { [difficulty in GameDifficulty]: number } = {
      easy: 0.45,
      normal: 0.3,
      hard: 0.15,
    }

    for (const [difficulty, minSeparation] of Object.entries(separations)) {
      for (let deal = 0; deal < 40; deal++) {
        const dealt = await getIndividualChallenge({
          accessorId: 'isoCode',
          difficulty: difficulty as GameDifficulty,
          regions: [],
        })
        const trajectory = dealt.trajectory
        if (!trajectory) continue

        const metric = trajectory.metric
        const answer = readTrend(TRENDS[dealt.country]?.[metric], metric)!
        for (const option of trajectory.options) {
          if (option === dealt.country) continue
          const decoy = readTrend(TRENDS[option]?.[metric], metric)
          expect(decoy).toBeDefined()
          // Decisively the other way — never 'flat', which would read as filler.
          expect(decoy!.direction).not.toBe('flat')
          expect(decoy!.direction).not.toBe(answer.direction)
          expect(relativeGap(decoy!.endAmount, answer.endAmount)).toBeGreaterThanOrEqual(
            minSeparation
          )
        }
      }
    }
  })

  it('still fills a board often enough to keep dealing at every difficulty', async () => {
    process.env.FORCE_INDIVIDUAL_VARIANT = 'trajectory-match'

    for (const difficulty of ['easy', 'normal', 'hard'] as GameDifficulty[]) {
      let dealtCount = 0
      for (let deal = 0; deal < 60; deal++) {
        const dealt = await getIndividualChallenge({
          accessorId: 'isoCode',
          difficulty,
          regions: [],
        })
        if (dealt.trajectory) dealtCount++
      }
      expect(dealtCount).toBeGreaterThan(30)
    }
  })

  it('refuses to deal when the trends group is toggled off', async () => {
    process.env.FORCE_INDIVIDUAL_VARIANT = 'trajectory-match'
    const dealt = await getIndividualChallenge({
      accessorId: 'isoCode',
      difficulty: 'normal',
      regions: [],
      challengeOverrides: { trends: false },
    })
    expect(dealt.trajectory).toBeUndefined()
  })
})

describe('getTrendRaceChallenge (via getRoundChallenge)', () => {
  it('deals a decisive race over a shared window', async () => {
    process.env.FORCE_ROUND_TYPE = 'trend-race'
    const challenge = (await getRoundChallenge({ game: game('normal') })) as TrendRaceChallenge
    expect(challenge._type).toBe('trend-race-challenge')

    // Standings are a permutation of the options, winner first.
    expect([...challenge.standings].sort()).toEqual([...challenge.options].sort())
    expect(challenge.options).toContain(challenge.standings[0])

    // Every option moves in the raced direction over the SHARED window.
    const seek = challenge.direction === 'risen' ? 'rising' : 'falling'
    for (const isoCode of challenge.options) {
      const clipped = TRENDS[isoCode]![challenge.metric]!.filter(
        ([year]) => year >= challenge.windowStartYear
      )
      expect(readTrend(clipped, challenge.metric)?.direction).toBe(seek)
    }
  })

  it('never deals when the trends group is toggled off (unforced weights)', async () => {
    for (let i = 0; i < 40; i++) {
      const challenge = await getRoundChallenge({ game: game('normal', { trends: false }) })
      expect('_type' in challenge && challenge._type === 'trend-race-challenge').toBe(false)
    }
  })
})

describe('scoreTrendRace', () => {
  const challenge: TrendRaceChallenge = {
    _type: 'trend-race-challenge',
    metric: 'childMortality',
    direction: 'fallen',
    options: ['KR', 'BD', 'TR', 'PT', 'PL'],
    standings: ['BD', 'KR', 'TR', 'PT', 'PL'],
    windowStartYear: 1983,
    durationSeconds: 30,
    maximumPoints: 15,
  }

  it('pays full marks for the winner and tapers to nothing for the weakest', async () => {
    expect(scoreTrendRace({ challenge, submittedGuesses: ['BD'] })).toEqual({
      scored: 15,
      maximum: 15,
    })
    const runnerUp = scoreTrendRace({ challenge, submittedGuesses: ['KR'] }).scored
    expect(runnerUp).toBeGreaterThan(0)
    expect(runnerUp).toBeLessThan(15)
    expect(scoreTrendRace({ challenge, submittedGuesses: ['PL'] }).scored).toBe(0)
  })

  it('scores nothing for a foreign pick or an empty submission', async () => {
    expect(scoreTrendRace({ challenge, submittedGuesses: ['SE'] }).scored).toBe(0)
    expect(scoreTrendRace({ challenge, submittedGuesses: [] }).scored).toBe(0)
  })
})
