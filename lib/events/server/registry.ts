import type { Redis } from '@upstash/redis'
import type { ClientEvent, ClientEventData, ClientEventTarget } from '~~/types/events.types'
import type { EventHandler } from '~~/server/middleware/socket.server'
import { enqueueGameTask, type GameServer, type GameSocket, type SocketData } from '../server-side'
import { recordSeatEvent } from './seat-journal'
import { closeTutorialHandler } from './close-tutorial.handler'
import { enterMovementPhaseHandler } from './enter-movement-phase.handler'
import { roundPlayHandler } from './round-play.handler'
import { buyHintHandler } from './buy-hint.handler'
import { spendPickHandler } from './spend-pick.handler'
import { finalLightHandler } from './final-light.handler'
import { finalRevealDoneHandler } from './final-reveal-done.handler'
import { roundRevealDoneHandler } from './round-reveal-done.handler'
import { joinEventHandler } from './join.event'
import { setColorHandler } from './set-color.handler'
import { setNameHandler } from './set-name.handler'
import { startGameHandler } from './start-game.handler'
import { submitFinalChallengeAnswerHandler } from './submit-final-challenge-answer.handler'
import { submitChainMoveHandler } from './submit-chain-move.handler'
import { pullRipCordHandler } from './pull-rip-cord.handler'
import { submitManhuntMoveHandler } from './submit-manhunt-move.handler'
import { submitGovernmentPickHandler } from './submit-government-pick.handler'
import { submitManhuntClaimHandler } from './submit-manhunt-claim.handler'
import { submitManhuntLeakHandler } from './submit-manhunt-leak.handler'
import { submitManhuntPingHandler } from './submit-manhunt-ping.handler'
import { submitManhuntSubpoenaHandler } from './submit-manhunt-subpoena.handler'
import { fetchManhuntIntelHandler } from './fetch-manhunt-intel.handler'
import { fetchTwoTruthsReceiptsHandler } from './fetch-two-truths-receipts.handler'
import { fetchVintageStoryHandler } from './fetch-vintage-story.handler'
import { fetchUnmaskDossierHandler } from './fetch-unmask-dossier.handler'
import { fetchCompositionBoardHandler } from './fetch-composition-board.handler'
import { submitCompositionDropHandler } from './submit-composition-drop.handler'
import { manhuntReadyHandler } from './manhunt-ready.handler'
import { uniqueReadyHandler } from './unique-ready.handler'
import { chainReadyHandler } from './chain-ready.handler'
import { fetchUniqueSheetHandler } from './fetch-unique-sheet.handler'
import { submitUniqueAnswerHandler } from './submit-unique-answer.handler'
import { sweepReadyHandler } from './sweep-ready.handler'
import { governmentReadyHandler } from './government-ready.handler'
import {
  compositionReadyHandler,
  empireReadyHandler,
  terraReadyHandler,
  unmaskReadyHandler,
} from './classic-ready.handler'
import { timelineReadyHandler } from './timeline-ready.handler'
import { timelineRevealDoneHandler } from './timeline-reveal-done.handler'
import { gateRevealDoneHandler } from './gate-reveal-done.handler'
import { submitSweepClaimHandler } from './submit-sweep-claim.handler'
import { manhuntTauntHandler } from './manhunt-taunt.handler'
import { submitHeritagePinHandler } from './submit-heritage-pin.handler'
import { submitTimelinePlacementHandler } from './submit-timeline-placement.handler'
import { submitGroupChallengeAnswersHandler } from './submit-group-challenge-answers.handler'
import { submitIndividualChallengeAnswersHandler } from './submit-individual-challenge-answer.handler'
import { updateByIndexHandler } from './update-by-index.handler'
import { playerCheeringHandler } from './player-cheering.handler'
import { playerGuessingHandler } from './player-guessing.handler'
import { kickPlayerHandler } from './kick-player.handler'
import { addBotHandler, removeBotHandler } from './add-bot.handler'
import { setSpectatorAccessHandler } from './set-spectator-access.handler'
import { updateConfigurationHandler } from './update-configuration.handler'

/**
 * THE client-event → handler table: the socket dispatch subscribes from it,
 * and the replay harness drives recorded games through the same handlers.
 * A client event without a handler is a compile error.
 */
export const SERVER_SIDE_EVENT_HANDLERS: {
  [clientEvent in ClientEvent]: {
    handler: EventHandler
  }
} = {
  join: {
    handler: joinEventHandler,
  },
  'set-name': {
    handler: setNameHandler,
  },
  'set-color': {
    handler: setColorHandler,
  },
  'start-game': {
    handler: startGameHandler,
  },
  'submit-individual-challenge-answer': {
    handler: submitIndividualChallengeAnswersHandler,
  },
  'submit-group-challenge-answers': {
    handler: submitGroupChallengeAnswersHandler,
  },
  'buy-hint': {
    handler: buyHintHandler,
  },
  'spend-pick': {
    handler: spendPickHandler,
  },
  'final-light': {
    handler: finalLightHandler,
  },
  'submit-chain-move': {
    handler: submitChainMoveHandler,
  },
  'pull-rip-cord': {
    handler: pullRipCordHandler,
  },
  'submit-heritage-pin': {
    handler: submitHeritagePinHandler,
  },
  'submit-government-pick': {
    handler: submitGovernmentPickHandler,
  },
  'submit-manhunt-move': {
    handler: submitManhuntMoveHandler,
  },
  'submit-manhunt-leak': {
    handler: submitManhuntLeakHandler,
  },
  'submit-manhunt-claim': {
    handler: submitManhuntClaimHandler,
  },
  'submit-manhunt-ping': {
    handler: submitManhuntPingHandler,
  },
  'submit-manhunt-subpoena': {
    handler: submitManhuntSubpoenaHandler,
  },
  'manhunt-ready': {
    handler: manhuntReadyHandler,
  },
  'unique-ready': {
    handler: uniqueReadyHandler,
  },
  'chain-ready': {
    handler: chainReadyHandler,
  },
  'submit-unique-answer': {
    handler: submitUniqueAnswerHandler,
  },
  // Reads one seat's own words; answers the requesting socket only
  'fetch-unique-sheet': {
    handler: fetchUniqueSheetHandler,
  },
  'sweep-ready': {
    handler: sweepReadyHandler,
  },
  'government-ready': {
    handler: governmentReadyHandler,
  },
  'terra-ready': {
    handler: terraReadyHandler,
  },
  'unmask-ready': {
    handler: unmaskReadyHandler,
  },
  'empire-ready': {
    handler: empireReadyHandler,
  },
  'composition-ready': {
    handler: compositionReadyHandler,
  },
  'timeline-ready': {
    handler: timelineReadyHandler,
  },
  'timeline-reveal-done': {
    handler: timelineRevealDoneHandler,
  },
  'gate-reveal-done': {
    handler: gateRevealDoneHandler,
  },
  'submit-sweep-claim': {
    handler: submitSweepClaimHandler,
  },
  // Ephemeral taunt relay — no permanent state written
  'manhunt-taunt': {
    handler: manhuntTauntHandler,
  },
  // Reads only the requester's own secret intel; answers on their socket
  'fetch-manhunt-intel': {
    handler: fetchManhuntIntelHandler,
  },
  // Reads one round's story; answers the requesting socket once it is graded
  'fetch-vintage-story': {
    handler: fetchVintageStoryHandler,
  },
  // Reads one seat's dossier; answers the requesting socket only
  'fetch-unmask-dossier': {
    handler: fetchUnmaskDossierHandler,
  },
  // Reads one round's receipts; answers the requesting socket once it may see them
  'fetch-two-truths-receipts': {
    handler: fetchTwoTruthsReceiptsHandler,
  },
  'submit-timeline-placement': {
    handler: submitTimelinePlacementHandler,
  },
  'submit-composition-drop': {
    handler: submitCompositionDropHandler,
  },
  // Reads one seat's own board; answers the requesting socket only
  'fetch-composition-board': {
    handler: fetchCompositionBoardHandler,
  },
  'close-tutorial': {
    handler: closeTutorialHandler,
  },
  'enter-movement-phase': {
    handler: enterMovementPhaseHandler,
  },
  // Does not write to permanent game state
  'update-by-index': {
    handler: updateByIndexHandler,
  },
  // Ephemeral live guess relay (group rounds) — no permanent state written
  'player-guessing': {
    handler: playerGuessingHandler,
  },
  // Ephemeral emoji cheer relay — no permanent state written
  'player-cheering': {
    handler: playerCheeringHandler,
  },
  'submit-final-challenge-answer': {
    handler: submitFinalChallengeAnswerHandler,
  },
  'update-configuration': {
    handler: updateConfigurationHandler,
  },
  'set-spectator-access': {
    handler: setSpectatorAccessHandler,
  },
  'kick-player': {
    handler: kickPlayerHandler,
  },
  'add-bot': {
    handler: addBotHandler,
  },
  'remove-bot': {
    handler: removeBotHandler,
  },
  'round-play': {
    handler: roundPlayHandler,
  },
  'round-reveal-done': {
    handler: roundRevealDoneHandler,
  },
  'final-reveal-done': {
    handler: finalRevealDoneHandler,
  },
  // Answered at the dispatch, outside the game queue: a render ack writes a
  // side key and a clock probe only needs its ack.
  'seat-rendered': {
    handler: () => undefined,
  },
  'time-sync': {
    handler: () => undefined,
  },
}

/**
 * The one chokepoint between a socket and a handler. The handler is chosen by
 * the payload, so the payload must name the event it was sent as (a `join`
 * carrying another event's payload would skip the binding). Every event but
 * `join` must target the player the socket is bound to, in the room it is
 * bound to — an unbound socket matches nothing. Server re-entries call
 * handlers directly and never pass through here.
 */
export const authorizeClientEvent = (
  eventKey: string,
  eventData: Partial<ClientEventData> | undefined,
  eventTarget: ClientEventTarget,
  bound: SocketData
): 'ok' | 'mismatch' | 'unbound' => {
  if (eventData?.event !== eventKey) return 'mismatch'
  if (eventKey === 'join') return 'ok'
  if (!bound.playerId || !bound.gameId) return 'unbound'
  return eventTarget.playerId === bound.playerId && eventTarget.gameId === bound.gameId
    ? 'ok'
    : 'unbound'
}

/** Dispatch-only events: never enqueued, never recorded for replay. */
export const UNQUEUED_CLIENT_EVENTS: readonly ClientEvent[] = ['seat-rendered', 'time-sync']

/** Ephemeral relays that change no game state — kept out of the replay record. */
export const UNRECORDED_CLIENT_EVENTS: readonly ClientEvent[] = [
  ...UNQUEUED_CLIENT_EVENTS,
  'player-guessing',
  'player-cheering',
  'manhunt-taunt',
  'fetch-manhunt-intel',
  'fetch-vintage-story',
  'fetch-unmask-dossier',
  'fetch-two-truths-receipts',
  'fetch-composition-board',
  'fetch-unique-sheet',
]

/**
 * THE way a client event runs: on the game's queue, recorded for replay
 * (unless it changes nothing) at the moment it is handled. The socket dispatch and the test table
 * both go through here, so what a test exercises is what production records.
 */
export const runClientEvent = ({
  io,
  redis,
  socket,
  eventTarget,
  eventData,
}: {
  io: GameServer
  redis: Redis
  socket: GameSocket
  eventTarget: ClientEventTarget
  eventData: ClientEventData
}) => {
  const event = eventData.event
  return enqueueGameTask(eventTarget.gameId, async () => {
    const receivedAt = Date.now()
    if (!UNRECORDED_CLIENT_EVENTS.includes(event)) {
      await recordSeatEvent(redis, eventTarget.gameId, {
        kind: 'event',
        at: receivedAt,
        actor: eventTarget.playerId,
        event,
        data: eventData,
      })
    }
    await SERVER_SIDE_EVENT_HANDLERS[event].handler({
      io,
      redis,
      socket,
      eventTarget,
      eventKey: event,
      eventData,
      receivedAt,
    })
  })
}
