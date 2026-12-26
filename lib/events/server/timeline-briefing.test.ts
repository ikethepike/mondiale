import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BRIEFING_CAP_MS, BRIEFING_RECAP_CAP_MS } from '~~/lib/round-beats'
import type { TimelineChallenge } from '~~/types/challenges/group-modes.type'
import type { Game } from '~~/types/game.types'
import type { EngineContext } from './round-engine'
import { testSeat } from './test-seat'
import {
  handleTimelineReady,
  mayPlaceTimeline,
  rearmTimeline,
  scheduleTimelineTimeout,
} from './timeline-turns'

const store = new Map<string, Game>()

const deal = (state: Partial<TimelineChallenge['state']> = {}) => {
  const game = {
    id: 'timeline-briefing',
    host: 'a',
    tiles: [],
    regions: [],
    difficulty: 'normal',
    started: true,
    players: { a: testSeat('a', 'round'), b: testSeat('b', 'round') },
    rounds: [
      {
        groupChallenge: {
          _type: 'timeline-challenge',
          turnSeconds: 22,
          revealSeconds: 7,
          maximumPoints: 15,
          state: {
            deck: ['battle-of-hastings', 'suez-canal', 'apollo-11'],
            placed: ['battle-of-hastings'],
            card: 1,
            order: ['a', 'b'],
            activeIndex: 0,
            turn: 0,
            deadline: 0,
            placements: [],
            briefing: true,
            ready: [],
            ...state,
          },
        },
        groupAnswers: {},
        playerTurns: {},
      },
    ],
  } as unknown as Game
  store.set(game.id, game)
  const ctx = {
    io: { in: () => ({ emit: () => true }) },
    redis: {
      get: async (key: string) => store.get(key),
      set: async (key: string, value: Game) => void store.set(key, value),
      expire: async () => 1,
    },
    socket: {},
    eventTarget: { gameId: game.id, playerId: 'a' },
  } as unknown as EngineContext
  return { game, ctx }
}

const live = () => store.get('timeline-briefing')!.rounds[0]!.groupChallenge as TimelineChallenge

beforeEach(() => {
  vi.useFakeTimers()
  store.clear()
})
afterEach(() => vi.useRealTimers())

describe('the Timeline rules card', () => {
  it('refuses a placement until the table is ready, then starts the first turn', async () => {
    const { game, ctx } = deal()
    expect(mayPlaceTimeline(live(), 'a', 0)).toBe(false)
    await handleTimelineReady(ctx, game, 'a')
    expect(live().state.deadline).toBe(0)
    await handleTimelineReady(ctx, game, 'b')
    expect(live().state.briefing).toBe(false)
    expect(live().state.deadline).toBeGreaterThan(Date.now())
    expect(mayPlaceTimeline(live(), 'a', 0)).toBe(true)
  })

  it('forces the start at the cap, sooner on a recap', async () => {
    for (const [recap, cap] of [
      [false, BRIEFING_CAP_MS],
      [true, BRIEFING_RECAP_CAP_MS],
    ] as const) {
      const { game, ctx } = deal({ recap })
      scheduleTimelineTimeout(ctx, game, live())
      await vi.advanceTimersByTimeAsync(cap - 100)
      expect(live().state.briefing).toBe(true)
      await vi.advanceTimersByTimeAsync(200)
      expect(live().state.briefing).toBe(false)
    }
  })

  it('re-arms the cap after a restart, but not while tutorials are up', async () => {
    const { game, ctx } = deal()
    rearmTimeline(ctx, game, { armBriefingCaps: false })
    await vi.advanceTimersByTimeAsync(BRIEFING_CAP_MS + 100)
    expect(live().state.briefing).toBe(true)
    rearmTimeline(ctx, game)
    await vi.advanceTimersByTimeAsync(BRIEFING_CAP_MS + 100)
    expect(live().state.briefing).toBe(false)
  })
})
