import { defineGameHandler } from '../server-side'
import { commitSeat, resolveFinalVerdict } from './seat-exits'

/** The gauntlet verdict's Continue: end the hold now, on the echoed verdict only. */
export const finalRevealDoneHandler = defineGameHandler(
  'final-reveal-done',
  async ({ game, player, server, eventData, eventTarget }) => {
    const { cursor } = player
    if (eventData.subject !== cursor.subject) {
      return server.emit({ event: 'update', game }, eventTarget)
    }
    if (cursor.step !== 'final-verdict') return
    resolveFinalVerdict(game, player, 'event:final-reveal-done')
    await commitSeat(server, game, player)
  }
)
