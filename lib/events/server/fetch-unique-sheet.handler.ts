import { isChallengeOfType } from '~~/lib/rounds'
import { defineGameHandler } from '../server-side'
import { fetchAnswerSheet } from './unique-beats'

/** A seat's own written words — the reload path. Answered on the requesting
 *  socket only: a rival's word is what lets you dodge the duplicate. */
export const fetchUniqueSheetHandler = defineGameHandler(
  'fetch-unique-sheet',
  async ({ game, eventData, eventTarget, redis, socket }) => {
    const index = eventData.round
    if (index !== game.rounds.length - 1) return
    if (!isChallengeOfType(game.rounds[index]?.groupChallenge, 'unique-or-bust-challenge')) return
    const sheet = await fetchAnswerSheet(redis, game.id, index)
    socket.emit(
      'unique-sheet',
      { event: 'unique-sheet', round: index, picks: sheet[eventTarget.playerId] ?? {} },
      eventTarget
    )
  }
)
