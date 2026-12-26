import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTOPILOT_GRACE_MS, NEW_ROUND_PAUSE_MS } from '~~/lib/round-beats'
import type { Game } from '~~/types/game.types'
import { enqueueGameTask } from '../server-side'
import { armAfkTakeover, forgetBotStateForTests } from './bot-brain'
import { joinEventHandler } from './join.event'
import { forgetRearmsForTests } from './rearm-round'
import { dropArmedTimersForTests, rearmSeats } from './seat-cursor'
import { testSeat } from './test-seat'
import { createTestTable, uniqueGameId, warmDeferredModules } from './test-table'

const settledGame = (): Game =>
  ({
    id: uniqueGameId('presence'),
    host: 'a',
    started: true,
    regions: [],
    variant: 'world',
    difficulty: 'normal',
    length: 'medium',
    liveGuesses: true,
    allowSpectators: true,
    challengeOverrides: {},
    tiles: Array.from({ length: 20 }, (_, position) => ({ position, type: 'normal' })),
    players: {
      a: testSeat('a', 'settled'),
      b: testSeat('b', 'settled'),
      bot: testSeat('bot', 'settled', { bot: true }),
    },
    spectators: { watcher: { id: 'watcher', joinedAtRound: 0 } },
    nextRoundAt: Date.now() + NEW_ROUND_PAUSE_MS,
    rounds: [
      {
        groupChallenge: { _type: 'two-truths-challenge', country: 'SE', cards: [] },
        groupAnswers: { a: {}, b: {}, bot: {} },
        playerTurns: {},
      },
    ],
  }) as unknown as Game

const joiningSocket = (playerId: string) =>
  ({
    id: `socket-${playerId}`,
    data: {},
    handshake: { auth: { playerId } },
    emit: () => true,
    join: async () => undefined,
    disconnect: () => undefined,
  }) as never

describe('a table every player has left', () => {
  beforeAll(warmDeferredModules, 60_000)
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    dropArmedTimersForTests()
    forgetRearmsForTests()
    forgetBotStateForTests()
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it.each([
    ['empty', []],
    ['spectators only', ['watcher']],
  ])('deals no further round (%s), and picks up when a player rejoins', async (_, left) => {
    const connected: string[] = [...left]
    const table = await createTestTable(settledGame(), { connected })
    rearmSeats(table.ctx('a'), await table.read())
    armAfkTakeover(table.ctx('a'), 'socket-a')
    armAfkTakeover(table.ctx('b'), 'socket-b')

    await vi.advanceTimersByTimeAsync(AUTOPILOT_GRACE_MS * 10)
    expect((await table.read()).rounds).toHaveLength(1)

    connected.push('a')
    await enqueueGameTask(table.id, () =>
      joinEventHandler({
        ...table.ctx('a'),
        socket: joiningSocket('a'),
        eventKey: 'join',
        eventData: { event: 'join', variant: 'world' },
      })
    )
    await vi.advanceTimersByTimeAsync(100)
    const resumed = await table.read()
    expect(resumed.rounds).toHaveLength(2)
    expect(resumed.players.a!.cursor.step).toBe('round')
    table.dispose()
  })

  it('keeps playing while one player is still connected', async () => {
    const table = await createTestTable(settledGame(), { connected: ['b'] })
    rearmSeats(table.ctx('a'), await table.read())
    await vi.advanceTimersByTimeAsync(NEW_ROUND_PAUSE_MS + 100)
    expect((await table.read()).rounds).toHaveLength(2)
    table.dispose()
  })
})
