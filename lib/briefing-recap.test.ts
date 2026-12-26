import { afterEach, describe, expect, it, vi } from 'vitest'
import { getRoundChallenge } from '~~/lib/challenges'
import { testSeat } from '~~/lib/events/server/test-seat'
import {
  BRIEFING_CAP_MS,
  BRIEFING_RECAP_CAP_MS,
  briefingCapMsFor,
  briefingStateOf,
} from '~~/lib/round-beats'
import { heldManhuntRole } from '~~/lib/manhunt'
import type { ManhuntChallenge } from '~~/types/challenges/group-modes.type'
import type { RoundChallengeKind } from '~~/types/challenges/traversal-challenge.type'
import type { Game, Round } from '~~/types/game.types'

const table = (rounds: Round[] = []) =>
  ({
    id: 'recap',
    host: 'a',
    regions: [],
    difficulty: 'normal',
    tiles: [],
    players: { a: testSeat('a'), b: testSeat('b'), c: testSeat('c') },
    rounds,
  }) as unknown as Game

const dealOver = async (kind: RoundChallengeKind, rounds: Round[] = []) => {
  vi.stubEnv('FORCE_ROUND_TYPE', kind)
  return getRoundChallenge({ game: table(rounds) })
}
const asRound = (groupChallenge: unknown) =>
  ({ groupChallenge, groupAnswers: {}, playerTurns: {} }) as unknown as Round

const hunt = (despotId: string, detectives: string[]) =>
  ({
    _type: 'manhunt-challenge',
    despotId,
    state: { ready: [], detectives },
  }) as unknown as ManhuntChallenge

afterEach(() => vi.unstubAllEnvs())

describe('a rules card dealt again', () => {
  it.each(['timeline', 'empire', 'composition', 'border-chain'] as const)(
    '%s shrinks to a recap the second time only',
    async kind => {
      const first = await dealOver(kind)
      expect(briefingStateOf(first)).toMatchObject({ briefing: true, ready: [] })
      expect(briefingStateOf(first)?.recap).toBeUndefined()
      expect(briefingCapMsFor(first)).toBe(BRIEFING_CAP_MS)

      const second = await dealOver(kind, [asRound(first)])
      expect(briefingStateOf(second)?.recap).toBe(true)
      expect(briefingCapMsFor(second)).toBe(BRIEFING_RECAP_CAP_MS)
    }
  )

  it('does not count a different mode as having read the card', async () => {
    const first = await dealOver('timeline')
    expect(briefingStateOf(await dealOver('empire', [asRound(first)]))?.recap).toBeUndefined()
  })
})

describe('the Despot’s two cards', () => {
  it('is a recap only for the side a seat has already played', () => {
    const earlier = [asRound(hunt('a', ['b', 'c']))]
    const swapped = hunt('b', ['a', 'c'])
    expect(heldManhuntRole(earlier, swapped, 'c')).toBe(true)
    expect(heldManhuntRole(earlier, swapped, 'a')).toBe(false)
    expect(heldManhuntRole(earlier, swapped, 'b')).toBe(false)
  })
})
