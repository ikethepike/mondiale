import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { capitalGuessScore } from '~~/lib/challenges'
import { GROUND_PLAN_LAYERS } from '~~/lib/ground-plan'
import {
  GROUND_PLAN_SECONDS_PER_LAYER,
  groundPlanSeconds,
  TIMEOUT_SLACK_MS,
} from '~~/lib/round-beats'
import {
  readTrendBackings,
  TREND_RACE_SECONDS,
  TREND_RACE_TUNING,
  trendBackingPay,
} from '~~/lib/trend-race'
import type {
  GroundPlanChallenge,
  PyramidSchemeChallenge,
  TrendRaceChallenge,
} from '~~/types/challenges/group-modes.type'
import type { ClientEventData } from '~~/types/events.types'
import type { Game } from '~~/types/game.types'
import type { Player } from '~~/types/player.type'
import { ABSENT_SUBMISSION, gradeGroupAnswer } from './grade-group-answer'
import { dropArmedTimersForTests, rearmSeats } from './seat-cursor'
import { createTestTable, uniqueGameId, type TestTable } from './test-table'
import { testCursor, testSeat } from './test-seat'

const PYRAMID: PyramidSchemeChallenge = {
  _type: 'pyramid-scheme-challenge',
  country: 'JP',
  options: ['NE', 'JP', 'QA', 'IN'],
  band: 'easy',
  maximumGuesses: 2,
  durationSeconds: 40,
  maximumPoints: 20,
}

const GROUND_PLAN: GroundPlanChallenge = {
  _type: 'ground-plan-challenge',
  country: 'US',
  city: 'Chicago',
  cut: { slug: 'chicago-loop', signature: true },
  crossings: 0,
  layers: [...GROUND_PLAN_LAYERS],
  secondsPerLayer: GROUND_PLAN_SECONDS_PER_LAYER,
  secondsPerHint: 5,
  durationSeconds: groundPlanSeconds(GROUND_PLAN_LAYERS.length),
  options: ['Houston', 'Chicago', 'Denver', 'Seattle'],
  maximumGuesses: 2,
  maximumPoints: 20,
}

const LONG_RUN: TrendRaceChallenge = {
  _type: 'trend-race-challenge',
  metric: 'childMortality',
  direction: 'fallen',
  options: ['KR', 'BD', 'PT', 'PL'],
  standings: ['BD', 'KR', 'PT', 'PL'],
  windowStartYear: 1964,
  windowEndYear: 2024,
  durationSeconds: TREND_RACE_SECONDS,
  maximumPoints: 20,
}

const buildGame = (players: Player[], groupChallenge: object): Game =>
  ({
    id: uniqueGameId('spend-pick'),
    host: 'a',
    started: true,
    regions: [],
    difficulty: 'easy',
    tiles: [],
    players: Object.fromEntries(players.map(player => [player.id, player])),
    rounds: [{ groupChallenge, groupAnswers: {}, playerTurns: {}, playStartsAt: Date.now() }],
  }) as unknown as Game

let tables: TestTable[] = []
const open = async (game: Game) => {
  const table = await createTestTable(game)
  tables.push(table)
  rearmSeats(table.ctx('a'), game)
  return table
}
const seatA = async (table: TestTable) => (await table.read()).players.a!
const send = async (table: TestTable, data: Record<string, unknown>) => {
  const { subject, seq } = (await seatA(table)).cursor
  await table.send('a', { ...data, subject, seq } as ClientEventData)
}
const onRound = () =>
  testSeat('a', 'round', { cursor: testCursor('round', { deadline: Date.now() + 40_000 }) })

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  dropArmedTimersForTests()
  for (const table of tables) table.dispose()
  tables = []
  vi.useRealTimers()
})

describe('spent option picks live on the seat', () => {
  it('records a pick once, and only an option of the live board', async () => {
    const table = await open(buildGame([onRound(), testSeat('b', 'round')], PYRAMID))
    await send(table, { event: 'spend-pick', pick: 'NE' })
    await send(table, { event: 'spend-pick', pick: 'NE' })
    await send(table, { event: 'spend-pick', pick: 'FR' })
    expect((await seatA(table)).cursor.spent).toEqual(['NE'])
  })

  it('stops at the cap', async () => {
    const table = await open(buildGame([onRound(), testSeat('b', 'round')], PYRAMID))
    for (const pick of ['NE', 'QA', 'IN']) await send(table, { event: 'spend-pick', pick })
    expect((await seatA(table)).cursor.spent).toEqual(['NE', 'QA'])
  })

  it('refuses a pick that left the player after the seat clock ran out', async () => {
    const game = buildGame([onRound(), testSeat('b', 'round')], PYRAMID)
    game.rounds[0]!.playStartsAt = Date.now() - PYRAMID.durationSeconds * 1000 - 1000
    const table = await open(game)
    await send(table, { event: 'spend-pick', pick: 'JP' })
    expect((await seatA(table)).cursor.spent).toBeUndefined()
  })

  it('ignores a board that is not priced by attempt', async () => {
    const typed = { ...PYRAMID, _type: 'capital-guess-challenge', maximumGuesses: undefined }
    const table = await open(buildGame([onRound(), testSeat('b', 'round')], typed))
    await send(table, { event: 'spend-pick', pick: 'NE' })
    expect((await seatA(table)).cursor.spent).toBeUndefined()
  })

  it('prices a reloaded seat on its record, not the submit it sends', async () => {
    // The reload exploit: a wrong pick, a refresh, then the answer submitted
    // as if it were the first try.
    const table = await open(buildGame([onRound(), testSeat('b', 'round')], PYRAMID))
    await send(table, { event: 'spend-pick', pick: 'NE' })
    await send(table, { event: 'submit-group-challenge-answers', ranking: ['JP'] })
    const round = (await table.read()).rounds[0]!
    expect(round.playerTurns.a?.points.scored).toBe(capitalGuessScore(2, 2, 20))
    expect(round.groupAnswers.a?.submitted).toEqual(['NE', 'JP'])
  })

  it('prices a recorded answer as the attempt it was', async () => {
    const table = await open(buildGame([onRound(), testSeat('b', 'round')], PYRAMID))
    await send(table, { event: 'spend-pick', pick: 'JP' })
    await send(table, { event: 'submit-group-challenge-answers', ranking: ['JP'] })
    const round = (await table.read()).rounds[0]!
    expect(round.playerTurns.a?.points.scored).toBe(20)
    expect(round.groupAnswers.a?.submitted).toEqual(['JP'])
  })

  it('keeps the record through the verdict, and ignores a pick that lands after it', async () => {
    const table = await open(buildGame([onRound(), testSeat('b', 'round')], PYRAMID))
    await send(table, { event: 'spend-pick', pick: 'NE' })
    await send(table, { event: 'submit-group-challenge-answers', ranking: ['NE', 'JP'] })
    const verdict = await seatA(table)
    expect(verdict.cursor.step).toBe('round-verdict')
    expect(verdict.cursor.spent).toEqual(['NE'])
    await send(table, { event: 'spend-pick', pick: 'QA' })
    expect((await seatA(table)).cursor.spent).toEqual(['NE'])
  })

  it('records city names on a ground plan board and prices them', async () => {
    const table = await open(buildGame([onRound(), testSeat('b', 'round')], GROUND_PLAN))
    await send(table, { event: 'spend-pick', pick: 'Houston' })
    await send(table, { event: 'spend-pick', pick: 'Paris' })
    expect((await seatA(table)).cursor.spent).toEqual(['Houston'])
    await send(table, {
      event: 'submit-group-challenge-answers',
      ranking: ['US'],
      cities: ['Chicago'],
    })
    const round = (await table.read()).rounds[0]!
    expect(round.playerTurns.a?.points.scored).toBe(capitalGuessScore(2, 2, 20))
  })

  it("keeps an absent seat's spent picks on the scorecard at zero pay", async () => {
    const game = buildGame([onRound()], PYRAMID)
    const { scoring, answer } = await gradeGroupAnswer({
      game,
      round: game.rounds[0]!,
      playerId: 'a',
      submission: ABSENT_SUBMISSION,
      seat: { ...game.players.a!.cursor, spent: ['NE'] },
      absent: true,
    })
    expect(scoring.scored).toBe(0)
    expect(answer.submitted).toEqual(['NE'])
  })

  it('stamps a Long Run backing on the server clock and prices the last one', async () => {
    const game = buildGame([onRound(), testSeat('b', 'round')], LONG_RUN)
    const start = Date.now()
    game.rounds[0]!.playStartsAt = start
    const table = await open(game)
    const runTo = (position: number) =>
      vi.setSystemTime(
        start +
          (TREND_RACE_TUNING.paradeSeconds + position * TREND_RACE_TUNING.runSeconds) * 1000 +
          TIMEOUT_SLACK_MS
      )
    await send(table, { event: 'spend-pick', pick: 'KR' })
    await send(table, { event: 'spend-pick', pick: 'FR' })
    runTo(0.5)
    await send(table, { event: 'spend-pick', pick: 'KR' })
    await send(table, { event: 'spend-pick', pick: 'BD' })
    const backings = [
      { isoCode: 'KR', at: 0 },
      { isoCode: 'BD', at: 0.5 },
    ]
    expect(readTrendBackings((await seatA(table)).cursor.spent)).toEqual(backings)

    runTo(1)
    await send(table, { event: 'submit-group-challenge-answers', ranking: ['KR'] })
    const round = (await table.read()).rounds[0]!
    expect(round.groupAnswers.a?.backings).toEqual(backings)
    expect(round.playerTurns.a?.points.scored).toBe(
      trendBackingPay(LONG_RUN, { isoCode: 'BD', at: 0.5 })
    )
  })

  it('prices an unrecorded Long Run answer at the moment it arrives', async () => {
    const game = buildGame([onRound(), testSeat('b', 'round')], LONG_RUN)
    game.rounds[0]!.playStartsAt = Date.now() - TREND_RACE_SECONDS * 1000 - TIMEOUT_SLACK_MS
    const table = await open(game)
    await send(table, { event: 'submit-group-challenge-answers', ranking: ['BD'] })
    const round = (await table.read()).rounds[0]!
    expect(round.playerTurns.a?.points.scored).toBe(
      trendBackingPay(LONG_RUN, { isoCode: 'BD', at: 1 })
    )
  })

  it('pays an absent Long Run seat off its recorded backing, and nothing without one', async () => {
    const game = buildGame([onRound()], LONG_RUN)
    const settle = (spent?: string[]) =>
      gradeGroupAnswer({
        game,
        round: game.rounds[0]!,
        playerId: 'a',
        submission: ABSENT_SUBMISSION,
        seat: { ...game.players.a!.cursor, spent },
        absent: true,
      })
    const backed = await settle(['KR@0.0000', 'BD@0.2500'])
    expect(backed.scoring.scored).toBe(trendBackingPay(LONG_RUN, { isoCode: 'BD', at: 0.25 }))
    expect(backed.answer.submitted).toEqual(['BD'])
    expect((await settle()).scoring).toEqual({ scored: 0, maximum: 20 })
  })
})
