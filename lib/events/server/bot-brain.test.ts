import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AUTOPILOT_GRACE_MS,
  BOT_BROWSE_ACK_JITTER_MS,
  BOT_BROWSE_ACK_MS,
  BOT_PUMP_MS,
  GATE_BROWSE_CAP_MS,
  NEW_ROUND_PAUSE_MS,
  revealBudgetMsFor,
} from '~~/lib/round-beats'
import type {
  NeighbourBlitzChallenge,
  PyramidSchemeChallenge,
  SilhouetteChallenge,
} from '~~/types/challenges/group-modes.type'
import type { Game, Round } from '~~/types/game.types'
import type { Player } from '~~/types/player.type'
import type {
  MembershipChallenge,
  SunsetBlitzChallenge,
  YearbookChallenge,
} from '~~/types/challenges/final-challenge.type'
import { oddOneOut } from '~~/types/challenges/final-challenge.type'
import { yearbookYear } from '~~/lib/challenges/final-challenge'
import { sunsetQuota } from '~~/lib/sunset-pace'
import { EVENTS } from '~~/data/events.gen'
import { gradeGroupAnswer } from './grade-group-answer'
import {
  armAfkTakeover,
  armBotPump,
  composeClassicSubmission,
  finalAnswerFor,
  releaseAutopilot,
} from './bot-brain'
import type { EngineContext } from './round-engine'
import { seatSubject } from '~~/lib/seat-transitions'
import { testCursor, testSeat } from './test-seat'

const BLITZ: NeighbourBlitzChallenge = {
  _type: 'neighbour-blitz-challenge',
  country: 'DE',
  neighbours: ['FR', 'PL', 'CZ', 'AT', 'CH', 'DK'],
  durationSeconds: 45,
  maximumPoints: 10,
} as NeighbourBlitzChallenge

const BUZZ: SilhouetteChallenge = {
  _type: 'silhouette-challenge',
  country: 'SE',
  durationSeconds: 25,
  maximumPoints: 10,
} as SilhouetteChallenge

const buildGame = (challenge: object, players: Player[]): Game =>
  ({
    id: 'bot-test',
    host: 'human',
    tiles: [],
    regions: [],
    difficulty: 'normal',
    started: true,
    players: Object.fromEntries(players.map(player => [player.id, player])),
    rounds: [{ groupChallenge: { ...challenge }, groupAnswers: {}, playerTurns: {} }],
  }) as unknown as Game

const roundOf = (game: Game): Round => game.rounds[0]

describe('composeClassicSubmission', () => {
  it("composes a blitz answer sliced from the mode's own correct set", async () => {
    const game = buildGame(BLITZ, [testSeat('bot:x', 'round', { bot: true })])
    const submission = await composeClassicSubmission(game, roundOf(game), 'bot:x')
    expect(submission).toBeDefined()
    expect(submission!.ranking.length).toBeGreaterThanOrEqual(1)
    for (const isoCode of submission!.ranking) {
      expect(BLITZ.neighbours).toContain(isoCode)
    }
    // The composed answer grades through the REAL scorer to a real score.
    const { scoring } = await gradeGroupAnswer({
      game,
      round: roundOf(game),
      playerId: 'bot:x',
      submission: submission!,
    })
    expect(scoring.scored).toBeGreaterThan(0)
    expect(scoring.scored).toBeLessThanOrEqual(BLITZ.maximumPoints)
  })

  it('composes a single-pick buzz answer the grader prices', async () => {
    const game = buildGame(BUZZ, [testSeat('bot:x', 'round', { bot: true })])
    const submission = await composeClassicSubmission(game, roundOf(game), 'bot:x')
    expect(submission).toBeDefined()
    expect(submission!.ranking.length).toBeLessThanOrEqual(1)
    const { scoring } = await gradeGroupAnswer({
      game,
      round: roundOf(game),
      playerId: 'bot:x',
      submission: submission!,
    })
    expect(scoring.maximum).toBe(BUZZ.maximumPoints)
    expect(scoring.scored).toBeLessThanOrEqual(BUZZ.maximumPoints)
  })

  it('returns nothing for a seat the ranking round never dealt to', async () => {
    const game = buildGame({ countriesPerPlayer: {}, id: 'population', maximumPoints: 10 }, [
      testSeat('bot:x', 'round', { bot: true }),
    ])
    const submission = await composeClassicSubmission(game, roundOf(game), 'bot:x')
    expect(submission).toBeUndefined()
  })
})

describe('finalAnswerFor', () => {
  const game = buildGame(BUZZ, [testSeat('bot:x', 'final', { bot: true })])

  const MEMBERSHIP: MembershipChallenge = {
    _type: 'membership-challenge',
    organization: 'eu',
    lineup: ['DE', 'FR', 'IT', 'NO'],
    exception: 'NO',
  } as unknown as MembershipChallenge

  it('membership answers stay inside the lineup, hit or miss', async () => {
    for (const share of [0, 1]) {
      const answer = await finalAnswerFor(MEMBERSHIP, share, game)
      if (answer?._type !== 'membership-challenge') throw new Error('wrong shape')
      expect(MEMBERSHIP.lineup).toContain(answer.isoCode)
      if (share === 1) expect(answer.isoCode).toBe(oddOneOut(MEMBERSHIP))
      if (share === 0) expect(answer.isoCode).not.toBe(oddOneOut(MEMBERSHIP))
    }
  })

  it('sunset names meet the quota on a hit and fall short on a miss', async () => {
    const sunset: SunsetBlitzChallenge = {
      _type: 'sunset-blitz-challenge',
      countries: ['SE', 'NO', 'DK', 'FI', 'IS', 'EE'],
      quotaRatio: 0.5,
    } as unknown as SunsetBlitzChallenge
    const quota = sunsetQuota(sunset)
    const hit = await finalAnswerFor(sunset, 1, game)
    const miss = await finalAnswerFor(sunset, 0, game)
    if (hit?._type !== 'sunset-blitz-challenge' || miss?._type !== 'sunset-blitz-challenge')
      throw new Error('wrong shape')
    expect(hit.namedCountries.length).toBeGreaterThanOrEqual(quota)
    expect(miss.namedCountries.length).toBeLessThan(quota)
  })

  it('yearbook dials inside the tolerance on a hit, outside on a miss', async () => {
    const yearbook: YearbookChallenge = {
      _type: 'yearbook-challenge',
      // Any real event anchors the dial — the test pins offsets, not history.
      headlines: [Object.keys(EVENTS)[0]],
      tolerance: 3,
    } as unknown as YearbookChallenge
    const year = yearbookYear(yearbook)
    expect(year).toBeDefined()
    if (year === undefined) return
    const hit = await finalAnswerFor(yearbook, 1, game)
    const miss = await finalAnswerFor(yearbook, 0, game)
    if (hit?._type !== 'yearbook-challenge' || miss?._type !== 'yearbook-challenge')
      throw new Error('wrong shape')
    expect(Math.abs(hit.year - year)).toBeLessThanOrEqual(yearbook.tolerance)
    expect(Math.abs(miss.year - year)).toBeGreaterThan(yearbook.tolerance)
  })
})

describe('the AFK autopilot lifecycle', () => {
  const store = new Map<string, Game>()
  const emitted: { event: string; payload?: Record<string, unknown> }[] = []
  let roomSockets: { id: string; data: { playerId?: string } }[] = []

  const context = (game: Game, playerId: string): EngineContext => {
    store.set(game.id, game)
    return {
      io: {
        in: () => ({
          emit: (event: string, payload: Record<string, unknown>) =>
            emitted.push({ event, payload }),
          fetchSockets: async () => roomSockets,
        }),
      },
      redis: {
        get: async (key: string) => store.get(key),
        set: async (key: string, value: Game) => void store.set(key, value),
        expire: async () => 1,
      },
      socket: {},
      eventTarget: { gameId: game.id, playerId },
    } as unknown as EngineContext
  }

  beforeEach(() => {
    vi.useFakeTimers()
    store.clear()
    emitted.length = 0
    roomSockets = []
  })

  afterEach(() => vi.useRealTimers())

  const elapseGrace = async () => {
    await vi.advanceTimersByTimeAsync(AUTOPILOT_GRACE_MS + 10)
    await vi.runAllTicks()
  }

  it('takes over a seat whose socket stayed gone past the grace window', async () => {
    const game = buildGame(BUZZ, [testSeat('human', 'round')])
    armAfkTakeover(context(game, 'human'), 'dead-socket')
    await elapseGrace()
    expect(store.get('bot-test')!.players['human'].autopilot).toEqual({ sinceRound: 0 })
    expect(emitted.map(entry => entry.event)).toContain('table-notice')
  })

  it('stands down when the player reconnected on a new socket', async () => {
    const game = buildGame(BUZZ, [testSeat('human', 'round')])
    roomSockets = [{ id: 'fresh-socket', data: { playerId: 'human' } }]
    armAfkTakeover(context(game, 'human'), 'dead-socket')
    await elapseGrace()
    expect(store.get('bot-test')!.players['human'].autopilot).toBeUndefined()
  })

  it('never touches bots, finished seats, or unstarted games', async () => {
    const lobby = buildGame(BUZZ, [testSeat('human', 'lobby')])
    lobby.started = false
    armAfkTakeover(context(lobby, 'human'), 'dead-socket')
    await elapseGrace()
    expect(store.get('bot-test')!.players['human'].autopilot).toBeUndefined()

    const winner = buildGame(BUZZ, [testSeat('human', 'victory')])
    armAfkTakeover(context(winner, 'human'), 'dead-socket')
    await elapseGrace()
    expect(store.get('bot-test')!.players['human'].autopilot).toBeUndefined()
  })

  it('release clears the latch and reports the covered span', async () => {
    const covered = testSeat('human', 'scores', { autopilot: { sinceRound: 0 } })
    const game = buildGame(BUZZ, [covered])
    roundOf(game).playerTurns['human'] = { points: { scored: 7, maximum: 10 } }
    releaseAutopilot(context(game, 'human'), game, covered)
    expect(covered.autopilot).toBeUndefined()
    const summary = emitted.find(entry => entry.event === 'autopilot-summary')
    expect(summary?.payload).toMatchObject({ playerId: 'human', rounds: 1, scored: 7 })
    expect(emitted.find(entry => entry.event === 'table-notice')?.payload).toMatchObject({
      kind: 'autopilot-reclaimed',
    })
  })

  it('releases a winner to the table without the catch-up ceremony', async () => {
    const winner = testSeat('human', 'victory', { autopilot: { sinceRound: 0 } })
    const game = buildGame(BUZZ, [winner])
    releaseAutopilot(context(game, 'human'), game, winner)
    // The table still hears it — NoticeToast shows the line to everyone BUT
    // the named seat — while the summary card over the final standings does
    // not fire.
    expect(emitted.find(entry => entry.event === 'table-notice')?.payload).toMatchObject({
      kind: 'autopilot-reclaimed',
    })
    expect(emitted.find(entry => entry.event === 'autopilot-summary')).toBeUndefined()
  })
})

describe('the bot pump', () => {
  const store = new Map<string, Game>()
  let roomSockets: { id: string; data: { playerId?: string } }[] = []
  let fetches = 0
  let gameNumber = 0

  /** The pump map is module-level and keyed by game id, so every test needs a
   *  room of its own — a reused id inherits the previous test's live chain and
   *  `armBotPump` refuses the duplicate. */
  const pumpGameFor = (): Game => {
    const game = buildGame(BUZZ, [testSeat('bot:x', 'round', { bot: true })])
    game.id = `pump-test-${++gameNumber}`
    return game
  }

  const context = (game: Game): EngineContext => {
    store.set(game.id, game)
    return {
      io: { in: () => ({ emit: () => {}, fetchSockets: async () => roomSockets }) },
      redis: {
        get: async (key: string) => {
          fetches++
          return store.get(key)
        },
        set: async (key: string, value: Game) => void store.set(key, value),
        expire: async () => 1,
      },
      socket: {},
      eventTarget: { gameId: game.id, playerId: 'bot:x' },
    } as unknown as EngineContext
  }

  beforeEach(() => {
    vi.useFakeTimers()
    // Unsharded, so `machineOwnsGame` short-circuits without touching redis.
    // With a machine id set, the ownership claim's own reads would land on the
    // fetch counter below and the tick oracle would report ticks that never
    // happened.
    vi.stubEnv('FLY_MACHINE_ID', '')
    store.clear()
    fetches = 0
    roomSockets = [{ id: 'watcher', data: { playerId: 'human' } }]
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  /** Ticks are read-only state reads, so "did it fetch?" IS "did it tick?". */
  const ticked = async () => {
    const before = fetches
    await vi.advanceTimersByTimeAsync(BOT_PUMP_MS * 3)
    await vi.runAllTicks()
    return fetches > before
  }

  it('keeps ticking while anyone is still in the room', async () => {
    const game = pumpGameFor()
    armBotPump(context(game), game)
    expect(await ticked()).toBe(true)
  })

  it('stands down when the room empties, and a rejoin brings it back', async () => {
    const game = pumpGameFor()
    armBotPump(context(game), game)
    expect(await ticked()).toBe(true)

    // Everyone left: an all-brain table must not play on to an empty theatre,
    // nor keep re-claiming the room's ownership lease every beat.
    roomSockets = []
    await vi.advanceTimersByTimeAsync(BOT_PUMP_MS * 2)
    expect(await ticked()).toBe(false)

    // The recovery join.event owes it — including between rounds, where the
    // round engines have nothing to revive and skip `rearmLiveRound`.
    roomSockets = [{ id: 'back', data: { playerId: 'human' } }]
    game.players['bot:x'].cursor = testCursor('settled')
    game.nextRoundAt = Date.now() + NEW_ROUND_PAUSE_MS
    armBotPump(context(game), game)
    expect(await ticked()).toBe(true)
  })

  it('acks a browsable reveal rather than holding the table to its cap', async () => {
    const pyramid: PyramidSchemeChallenge = {
      _type: 'pyramid-scheme-challenge',
      country: 'JP',
      options: ['NE', 'JP', 'QA', 'IN'],
      band: 'easy',
      maximumGuesses: 2,
      durationSeconds: 40,
      maximumPoints: 10,
    }
    const game = buildGame(pyramid, [
      testSeat('bot:x', 'round-verdict', {
        bot: true,
        cursor: testCursor('round-verdict', {
          verdict: { kind: 'round', subject: seatSubject.round(0), scored: 4, maximum: 10 },
          holdUntil: Date.now() + revealBudgetMsFor(pyramid),
        }),
      }),
    ])
    game.id = `pump-test-${++gameNumber}`
    armBotPump(context(game), game)
    await vi.advanceTimersByTimeAsync(
      BOT_BROWSE_ACK_MS + BOT_BROWSE_ACK_JITTER_MS + BOT_PUMP_MS * 3
    )
    expect(BOT_BROWSE_ACK_MS + BOT_BROWSE_ACK_JITTER_MS).toBeLessThan(revealBudgetMsFor(pyramid))
    expect(store.get(game.id)!.players['bot:x'].cursor.step).toBe('scores')
  })

  it('acks a browsable gate verdict, so the table is not held to its cap', async () => {
    const subject = seatSubject.gate(1, 5)
    const game = buildGame({ _type: 'round' }, [
      testSeat('bot:x', 'gate-verdict', {
        bot: true,
        moves: [{ endTile: { position: 5, type: 'flag' } }] as Player['moves'],
        cursor: testCursor('gate-verdict', {
          subject,
          verdict: {
            kind: 'gate',
            subject,
            correct: false,
            timedOut: false,
            steps: 0,
            browsable: true,
          },
          holdUntil: Date.now() + GATE_BROWSE_CAP_MS,
        }),
      }),
      testSeat('human', 'round'),
    ])
    game.id = `pump-test-${++gameNumber}`
    armBotPump(context(game), game)
    await vi.advanceTimersByTimeAsync(
      BOT_BROWSE_ACK_MS + BOT_BROWSE_ACK_JITTER_MS + BOT_PUMP_MS * 3
    )
    expect(store.get(game.id)!.players['bot:x'].cursor.step).toBe('settled')
  })
})
