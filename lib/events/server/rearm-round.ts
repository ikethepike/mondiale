import type { Game } from '~~/types/game.types'
import type { EngineContext, RearmOptions } from './round-engine'
import { rearmAtlasChain } from './atlas-turns'
import { armBotPump, rearmAfkTakeovers } from './bot-brain'
import { rearmBorderChain } from './chain-turns'
import { rearmClassicRound } from './classic-rounds'
import { rearmHeritageHunt } from './heritage-beats'
import { rearmManhunt } from './manhunt-beats'
import { rearmGovernment } from './government-beats'
import { rearmSeats } from './seat-cursor'
import { rearmTimeline } from './timeline-turns'
import { rearmCleanSweep } from './sweep-beats'
import { rearmClassicBriefing } from './classic-briefing'
import { rearmUniqueOrBust } from './unique-beats'

/** How long one rearm sweep covers a game. A flapping (or replaying) client
 *  re-joins far more often than timers die; each sweep arms real timers that
 *  live until they fire, so unbounded sweeps are unbounded timer churn. */
const REARM_DEBOUNCE_MS = 5000
const lastRearmedAt = new Map<string, number>()
/** Test seam: a restart forgets its debounce along with its timers. */
export const forgetRearmsForTests = () => lastRearmedAt.clear()

/**
 * The clocked round engines pace themselves with in-process timers, so a
 * server restart — or a save that threw after its timer was already spent —
 * leaves a live round persisted in a state nobody will ever advance: a shot
 * clock at 0:00, a reveal hold that never lifts, a briefing cap that never
 * fires. Redis outlives all of it.
 *
 * A rejoin is the recovery moment: whoever refreshes first re-arms whatever follow-up the live
 * round is waiting on. Every engine's tasks re-read fresh state and die on
 * their staleness tokens (turn/beat counters, briefing/finished flags, the
 * settle latch), so calling this while the real timers are still alive arms
 * only harmless duplicates.
 */
export const rearmLiveRound = (
  ctx: EngineContext,
  game: Game,
  // An open rules card gates ONLY the briefing caps — a cap must not
  // force-start a round under it.
  options: RearmOptions = {
    armBriefingCaps: !Object.values(game.players).some(seat => seat.cursor.step === 'tutorial'),
  }
) => {
  const now = Date.now()
  const last = lastRearmedAt.get(game.id) ?? 0
  if (now - last < REARM_DEBOUNCE_MS) return
  lastRearmedAt.set(game.id, now)
  // The map only ever holds live rooms, but nothing removes finished ones —
  // sweep stale entries opportunistically so it can't grow for the life of
  // the process.
  for (const [gameId, at] of lastRearmedAt) {
    if (now - at > 3_600_000) lastRearmedAt.delete(gameId)
  }

  // Each rearm self-guards on its own mode; at most one acts per round.
  rearmBorderChain(ctx, game, options)
  rearmAtlasChain(ctx, game, options)
  rearmHeritageHunt(ctx, game)
  rearmTimeline(ctx, game, options)
  rearmManhunt(ctx, game, options)
  rearmGovernment(ctx, game, options)
  rearmUniqueOrBust(ctx, game, options)
  rearmCleanSweep(ctx, game, options)
  rearmClassicBriefing(ctx, game, options)
  rearmClassicRound(ctx, game)
  // Not a round engine: every seat's cursor timer and the table's reveal.
  rearmSeats(ctx, game)
  // Bot seats ride an in-memory pump like every other timer — a rejoin is
  // its recovery moment too (idempotent while a live pump runs). Ditto the
  // AFK takeovers a deploy's drain deliberately never armed.
  armBotPump(ctx, game)
  rearmAfkTakeovers(ctx, game)
}
