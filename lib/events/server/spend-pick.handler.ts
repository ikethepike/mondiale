import { attemptBoardOf } from '~~/lib/attempt-boards'
import { seatClockEndsAt, TIMEOUT_SLACK_MS } from '~~/lib/round-beats'
import { latestRound } from '~~/lib/rounds'
import type { Game } from '~~/types/game.types'
import type { Player } from '~~/types/player.type'
import { defineGameHandler } from '../server-side'
import { advanceSeat } from './seat-cursor'
import { commitSeat } from './seat-exits'

/** When the seat stops taking this pick, or undefined for a pick it never takes. */
const pickEndsAt = async (
  game: Game,
  player: Player,
  pick: string
): Promise<number | undefined> => {
  const { cursor } = player
  const spent = cursor.spent ?? []
  if (cursor.step === 'final') {
    const gauntlet = player.moves[0]?.challenge
    const question = gauntlet?._type === 'final-challenge' ? gauntlet.challenges[0] : undefined
    // Deferred module: only loads once a game reaches the gauntlet (#110).
    const { acceptsFinalPick } = await import('~~/lib/challenges/final-challenge')
    return question && acceptsFinalPick(question, spent, pick)
      ? (cursor.deadline ?? Infinity)
      : undefined
  }
  if (cursor.step !== 'round') return undefined
  const round = latestRound(game)
  const board = attemptBoardOf(round?.groupChallenge)
  if (!round || !board || !board.options.includes(pick)) return undefined
  if (spent.includes(pick) || spent.length >= board.maximumGuesses) return undefined
  return seatClockEndsAt(round, cursor.deadline) ?? Infinity
}

/**
 * A pick on the seat's live option board or multi-pick gauntlet question,
 * recorded before the view judges it — right and wrong alike, on the cursor
 * itself. The grade reads that record, so a reload cannot hand the guesses
 * back. It never says whether the pick was right.
 * A pick that left the player after the seat's clock ran out is never recorded:
 * the view has already shown that seat its timeout.
 */
export const spendPickHandler = defineGameHandler(
  'spend-pick',
  async ({ game, player, server, eventData, eventTarget, receivedAt }) => {
    const { cursor } = player
    if (eventData.subject !== cursor.subject) {
      return server.emit({ event: 'update', game }, eventTarget)
    }
    const endsAt = await pickEndsAt(game, player, eventData.pick)
    if (endsAt === undefined || receivedAt - TIMEOUT_SLACK_MS > endsAt) return
    advanceSeat(
      game,
      player,
      {
        step: cursor.step,
        subject: cursor.subject,
        deadline: cursor.deadline,
        spent: [...(cursor.spent ?? []), eventData.pick],
      },
      'event:spend-pick'
    )
    await commitSeat(server, game, player)
  }
)
