import { VINTAGE_TUNING } from '~~/lib/vintage-tuning'
import { vintageRuns } from './vintage-grade'
import { twoTruthsVerdicts } from './two-truths-deck'
import { stampFor, TWO_TRUTHS_TUNING } from '~~/lib/two-truths'
import type {
  CompositionPlacement,
  GovernmentAnswers,
  HalveChallenge,
  UniqueCategoryId,
  VintageChallenge,
} from '~~/types/challenges/group-modes.type'
import type { HalveLine } from '~~/types/halve.types'
import { randomBetween, randomInt, sample, sampleMany, shuffleArray } from '~~/lib/arrays'
import { clamp } from '~~/lib/number'
import {
  BOT_SHEET_CERTAINTY,
  BOT_SHEET_WRONG,
  botShare,
  chainRecall,
  isBrainSeat,
  jitteredShare,
  GATE_REMAINING,
  HOT_COLD_MAX_WANDER,
  MANHUNT_POUNCE_AT,
  PIN_SCATTER_BAND,
  SWEEP_ACCURACY,
} from '~~/lib/bots'
import { atlasWalked, pickAtlasMove } from '~~/lib/atlas-chain'
import { empirePots } from '~~/lib/empires'
import { replayPlacements, type CompositionBoard } from '~~/lib/composition'
import { isCorrectIndividualAnswer } from '~~/lib/challenges'
import { isStepGraded, LOGO_RULING_STEPS, solveGateSteps } from '~~/lib/gate-steps'
import { playableWorldCountries } from '~~/lib/game-rules'
import { offsetKm, type LatLng } from '~~/lib/geo'
import { HALVE_TUNING, halveIdealLine, loadHalveScene, slideToShare } from '~~/lib/halve'
import { sketchSubmission, sketchTarget, type OutlinePoint } from '~~/lib/outline'
import {
  AUTOPILOT_GRACE_MS,
  BOT_BROWSE_ACK_JITTER_MS,
  BOT_BROWSE_ACK_MS,
  BOT_CLASSIC_WINDOW,
  BOT_PUMP_MS,
  BOT_READY_JITTER_MS,
  BOT_READY_MS,
  BOT_SCORES_JITTER_MS,
  BOT_SCORES_MS,
  BOT_SWEEP_BASE_MS,
  BOT_SWEEP_JITTER_MS,
  BOT_SWEEP_SPREAD_MS,
  BOT_FINAL_ACK_JITTER_MS,
  BOT_FINAL_ACK_MS,
  BOT_FINAL_EXTRA_MS,
  BOT_MARKER_EXTRA_MS,
  BOT_TURN_JITTER_MS,
  BOT_TURN_THINK_MS,
  BOT_TUTORIAL_JITTER_MS,
  BOT_TUTORIAL_MS,
  BOT_UNIQUE_BASE_MS,
  BOT_UNIQUE_JITTER_MS,
  BOT_UNIQUE_REACH,
  BOT_UNIQUE_STAGGER_MS,
  BOT_UNTIMED_THINK_JITTER_MS,
  BOT_UNTIMED_THINK_MS,
  classicPlaySeconds,
  isBrowsableRound,
  isClassicGroupRound,
  seatWindowMsFor,
  CLASSIC_READY_EVENTS,
} from '~~/lib/round-beats'
import { expectChallengeType, latestRound } from '~~/lib/rounds'
import { gateClockFor } from '~~/lib/gate-timing'
import { isTerminalStep, RETIREMENT_STEPS } from '~~/lib/seat-transitions'
import { activePlayerId, canPullRipCord } from '~~/lib/chain'
import { speaksLanguage } from '~~/lib/language-rounds'
import { sweepUnclaimed } from '~~/lib/clean-sweep'
import { governmentKey, type GovernmentAnswer } from '~~/lib/government'
import {
  bordersBetween,
  canServeSubpoena,
  claimantOf,
  hasActed,
  huntCandidates,
  isPreSonarRound,
  isSheltered,
  leakWidths,
  legalManhuntMoves,
  MANHUNT_SUBPOENA_TOPICS,
  randomManhuntMove,
} from '~~/lib/manhunt'
import {
  activeTimelinePlayerId,
  correctSlotRange,
  drawnCard,
  placedYears,
  timelineEvent,
} from '~~/lib/timeline'
import { uniqueEntriesForLetter, uniqueRegisters } from '~~/lib/unique-or-bust'
import { PLACES } from '~~/data/places.gen'
import { COUNTRIES } from '~~/data/countries.gen'
import { roundChallengeKind } from '~~/types/challenges/traversal-challenge.type'
import type {
  FinalChallengeAnswer,
  FinalChallengeItem,
} from '~~/types/challenges/final-challenge.type'
import type { IndividualChallenge } from '~~/types/challenges/individual-challenge.type'
import type { Game, GameDifficulty, Round } from '~~/types/game.types'
import { worldRegions, type ISOCountryCode } from '~~/types/geography.types'
import type { Player } from '~~/types/player.type'
import type { ClientEventData } from '~~/types/events.types'
import { enqueueGameTask, isDraining, useServerSideEvents } from '../server-side'
import { machineOwnsGame } from './game-ownership'
import { atlasOpenMoves, currentAtlasChain } from './atlas-turns'
import { borderChainOpenMoves, currentBorderChain } from './chain-turns'
import { scheduleGameTask } from './deferred-task'
import { ABSENT_SUBMISSION, gradeGroupAnswer, type GroupSubmission } from './grade-group-answer'
import { compositionBoardOf } from './composition-board'
import { fetchUnmaskFile } from './unmask-file'
import { unmaskRungsShown } from '~~/lib/unmask-pace'
import { currentGovernment } from './government-beats'
import { currentHeritageHunt } from './heritage-beats'
import { currentManhunt, fetchManhuntSecret, isManhuntParticipant } from './manhunt-beats'
import { SERVER_SIDE_EVENT_HANDLERS } from './registry'
import { scheduleEngineTask, type EngineContext } from './round-engine'
import { retireSeat } from './seat-exits'
import { recordSeatEvent } from './seat-journal'
import { currentCleanSweep } from './sweep-beats'
import { currentBriefedClassic } from './classic-briefing'
import { currentTimeline, mayPlaceTimeline } from './timeline-turns'
import { currentUniqueOrBust } from './unique-beats'
import { sunsetQuota } from '~~/lib/sunset-pace'

/**
 * The bot brain: one self-rescheduling pump per game plays every brain seat —
 * lobby bots and autopiloted AFK seats alike — by calling the same exported
 * functions the wire handlers call, with the seat's id as the actor. No
 * socket is involved anywhere; every mutation re-enters the per-game queue
 * with a fresh fetch and dies on the same staleness tokens the engines use.
 *
 * The pump tick is READ-ONLY: it fetches, decides which seats owe an action,
 * and dispatches each act as its own queued task — so two acts can never
 * clobber each other's saves, and a stale decision dies inside the act's own
 * re-validation.
 */

/**
 * Per-process pump registry, ONE record per game so the pieces can never
 * fall out of lockstep: the chain token (a superseded chain's tick stops
 * instead of pumping in parallel), the last tick (arming is idempotent
 * while a chain runs, re-armable once it stales), and the rolled act-at
 * stamps (in-memory on purpose — a restart re-rolls, which just reads as a
 * slower bot).
 */
interface PumpRecord {
  token: symbol
  tickedAt: number
  acts: Map<string, number>
}
const pumps = new Map<string, PumpRecord>()
/** Test seam: a restart forgets every pump and presence stamp along with its timers. */
export const forgetBotStateForTests = () => {
  pumps.clear()
  seatPresenceAt.clear()
}

const PUMP_STALE_MS = BOT_PUMP_MS * 4
/** Dead-chain registry entries (ownership moved, fetch blew up) get swept
 *  opportunistically — the rearm-round map's own growth argument. */
const PUMP_SWEEP_MS = 3_600_000

const rollMs = (base: number, jitter: number) => randomBetween(base, base + jitter)

/**
 * The pump and its acts never speak to a client directly (every emit is a
 * room broadcast), but EngineContext requires a socket — and closing over a
 * LIVE one pins the whole disconnected Socket (handshake, engine.io refs)
 * for as long as the chain runs. Server-originated bot work carries this
 * inert stand-in instead; the four genuine socket uses (join binding, the
 * manhunt single-socket push, rate-limit buckets) are never on a bot path.
 */
const DETACHED_SOCKET = {} as EngineContext['socket']

export const gameHasBrainSeats = (game: Game): boolean =>
  Object.values(game.players).some(isBrainSeat)

/**
 * Arm the pump for a game with brain seats. Safe to call from every seam
 * (start-game, the rejoin rearm): a live chain refuses the duplicate.
 */
/** The replay harness plays recorded bot acts back itself; the brain must sit still. */
let brainEnabled = true
export const setBotBrainEnabled = (enabled: boolean) => {
  brainEnabled = enabled
}

export const armBotPump = (ctx: EngineContext, game: Game) => {
  if (!brainEnabled) return
  if (!game.started || !gameHasBrainSeats(game)) return
  const { gameId } = ctx.eventTarget
  const now = Date.now()
  for (const [staleId, record] of pumps) {
    if (now - record.tickedAt > PUMP_SWEEP_MS) pumps.delete(staleId)
  }
  const live = pumps.get(gameId)
  if (live && now - live.tickedAt < PUMP_STALE_MS) return
  // A fresh chain token retires any chain still limping for this game — a
  // queue backlog can outlive the stale window, and two immortal chains
  // double every fetch for the rest of the game.
  const record: PumpRecord = { token: Symbol('bot-pump'), tickedAt: now, acts: new Map() }
  pumps.set(gameId, record)
  scheduleTick({ ...ctx, socket: DETACHED_SOCKET }, record.token)
}

/**
 * The tick loop — deliberately NOT scheduleGameTask: that seam skips the
 * task body outright when the ownership check fails or throws, and a
 * reschedule living inside the body dies with it, killing every bot in the
 * game until a human rejoins. This loop makes the same ownership decision
 * itself, so a genuine ownership move stops the pump on purpose while a
 * transient Redis hiccup only skips one beat. The tick is READ-ONLY —
 * every write still re-enters the queue via the acts' scheduleEngineTask.
 */
const scheduleTick = (ctx: EngineContext, token: symbol) => {
  const { gameId } = ctx.eventTarget
  setTimeout(() => {
    void (async () => {
      const record = pumps.get(gameId)
      if (record?.token !== token) return
      if (isDraining()) return void pumps.delete(gameId)
      try {
        // Nobody is watching: an all-brain room (the last human went AFK and
        // the autopilot took the seat) would otherwise play itself to the end
        // in an empty theatre. Worse, the ownership check below RE-CLAIMS the
        // lease on every beat, so the pump alone kept a spectatorless room
        // pinned to this machine — exactly what the socket-gated heartbeat in
        // game-ownership.ts declines to do. Rejoining re-arms through
        // `rearmLiveRound`, so stopping here costs the room nothing.
        if (!(await ctx.io.in(gameId).fetchSockets()).length) return void pumps.delete(gameId)
        if (!(await machineOwnsGame(ctx.redis, gameId))) {
          // Another machine owns the room now — its own rejoin arms its pump.
          return void pumps.delete(gameId)
        }
        await enqueueGameTask(gameId, async () => {
          const server = useServerSideEvents(ctx)
          const game = await server.fetchGame(gameId)
          const playing =
            game?.started &&
            Object.values(game.players).some(
              seat =>
                isBrainSeat(seat) &&
                (!isTerminalStep(seat.cursor.step) || (seat.bot && seat.retiring))
            )
          if (!playing) return void pumps.delete(gameId)
          record.tickedAt = Date.now()
          pumpGame(ctx, game!, record)
        })
      } catch (error) {
        console.error(`Bot pump tick failed for ${gameId}`, error)
      }
      if (pumps.get(gameId)?.token === token) scheduleTick(ctx, token)
    })()
  }, BOT_PUMP_MS)
}

/**
 * One read-only pass: for every brain seat, find the beat it owes, roll an
 * act-at stamp the first time the beat is seen, and dispatch the act once the
 * stamp is due. The per-game stamp map is rebuilt each pass, so stamps for
 * beats that no longer exist fall away instead of accumulating.
 */
const pumpGame = (ctx: EngineContext, game: Game, record: PumpRecord) => {
  const { gameId } = ctx.eventTarget
  const previous = record.acts
  const current = new Map<string, number>()
  const now = Date.now()

  /** Register the seat's owed beat; returns true when its stamp is due. The
   *  delay is a thunk, rolled only the FIRST time the beat is seen — later
   *  ticks reuse the stamp and never pay for the roll. */
  const due = (key: string, delayMs: () => number): boolean => {
    const at = previous.get(key) ?? now + delayMs()
    if (at <= now) return true
    current.set(key, at)
    return false
  }

  const roundIndex = game.rounds.length - 1
  const round = latestRound(game)

  for (const seat of Object.values(game.players)) {
    if (!isBrainSeat(seat)) continue
    const actorCtx: EngineContext = { ...ctx, eventTarget: { gameId, playerId: seat.id } }

    const { step, subject, seq } = seat.cursor
    // A host asked this bot to leave mid-race: it plays out any round it is
    // still bound to, and retires the moment it stands somewhere safe. The
    // reveal retires a settled one before dealing, so it never takes a seat
    // in a fresh round's turn order.
    if (seat.bot && seat.retiring && RETIREMENT_STEPS.includes(step)) {
      dispatchRetirement(actorCtx, seq)
      continue
    }
    // A bot that WON while retiring: nothing left to leave — consume the
    // latch quietly or the podium row reads "Leaving after this round"
    // forever (the remove handler refuses winners, but a mid-gauntlet
    // removal can finish victorious before a retirement phase arrives).
    if (seat.bot && seat.retiring && step === 'victory') {
      dispatchRetirementClear(actorCtx, seat.id)
      continue
    }

    // Seat beats key on the cursor's subject and act on its seq: an act whose
    // seq has moved on by the time it runs dies in its own task.
    switch (step) {
      case 'tutorial': {
        if (due(`${seat.id}:${subject}`, () => rollMs(BOT_TUTORIAL_MS, BOT_TUTORIAL_JITTER_MS))) {
          dispatchCloseTutorial(actorCtx, seq)
        }
        break
      }
      case 'round': {
        if (!round) break
        planGroupChallenge({ ctx: actorCtx, game, round, roundIndex, seat, due })
        break
      }
      case 'round-verdict': {
        // A browsable reveal holds the seat until its Continue; unacked, every
        // bot keeps the table waiting out the whole browse cap.
        if (!isBrowsableRound(round?.groupChallenge)) break
        if (
          due(`${seat.id}:${subject}:browse`, () =>
            rollMs(BOT_BROWSE_ACK_MS, BOT_BROWSE_ACK_JITTER_MS)
          )
        ) {
          dispatchRevealDone(actorCtx, 'round-reveal-done', seq)
        }
        break
      }
      case 'scores': {
        if (due(`${seat.id}:${subject}`, () => rollMs(BOT_SCORES_MS, BOT_SCORES_JITTER_MS))) {
          dispatchScoresExit(actorCtx, seq)
        }
        break
      }
      case 'gate': {
        if (due(`${seat.id}:${subject}`, () => gateActDelay(game, seat))) {
          dispatchGateAnswer(actorCtx, seq)
        }
        break
      }
      case 'gate-verdict': {
        if (seat.cursor.verdict?.kind !== 'gate' || !seat.cursor.verdict.browsable) break
        if (
          due(`${seat.id}:${subject}:browse`, () =>
            rollMs(BOT_BROWSE_ACK_MS, BOT_BROWSE_ACK_JITTER_MS)
          )
        ) {
          dispatchRevealDone(actorCtx, 'gate-reveal-done', seq)
        }
        break
      }
      case 'final-verdict': {
        if (
          due(`${seat.id}:${subject}:browse`, () =>
            rollMs(BOT_FINAL_ACK_MS, BOT_FINAL_ACK_JITTER_MS)
          )
        ) {
          dispatchRevealDone(actorCtx, 'final-reveal-done', seq)
        }
        break
      }
      case 'final': {
        if (
          due(`${seat.id}:${subject}`, () =>
            rollMs(BOT_TURN_THINK_MS + BOT_FINAL_EXTRA_MS, BOT_TURN_JITTER_MS)
          )
        ) {
          dispatchFinalAnswer(actorCtx, seq)
        }
        break
      }
    }
  }

  record.acts = current
}

const dispatchRetirementClear = (ctx: EngineContext, playerId: string) => {
  scheduleEngineTask(ctx, 0, async (fresh, server) => {
    const seat = fresh.players[playerId]
    if (!seat?.bot || !seat.retiring || seat.cursor.step !== 'victory') return
    delete seat.retiring
    await recordSeatEvent(ctx.redis, fresh.id, {
      kind: 'event',
      at: Date.now(),
      actor: 'server',
      event: 'retire-clear',
      data: { playerId },
    })
    await server.updateGameState(fresh)
    server.emit({ event: 'update', game: fresh }, ctx.eventTarget)
  })
}

const dispatchRetirement = (ctx: EngineContext, seq: number) => {
  const { playerId } = ctx.eventTarget
  scheduleEngineTask(ctx, 0, async (fresh, server) => {
    const seat = fresh.players[playerId]
    if (!seat?.bot || !seat.retiring || seat.cursor.seq !== seq) return
    console.warn(`Retiring bot ${playerId} in ${ctx.eventTarget.gameId}`)
    retireSeat(fresh, seat)
    await recordSeatEvent(ctx.redis, fresh.id, {
      kind: 'event',
      at: Date.now(),
      actor: 'server',
      event: 'retire',
      data: { playerId },
    })
    await server.updateGameState(fresh)
    // Whole-snapshot: the seat leaves every panel and standings list at once.
    server.emit({ event: 'table-updated', game: fresh }, ctx.eventTarget)
    server.emit(
      {
        event: 'table-notice',
        kind: 'bot-removed',
        playerId,
        entryId: `bot-removed:${playerId}`,
        at: Date.now(),
      },
      ctx.eventTarget
    )
  })
}

/** The group-round beats a brain seat can owe, by round kind. */
const planGroupChallenge = ({
  ctx,
  game,
  round,
  roundIndex,
  seat,
  due,
}: {
  ctx: EngineContext
  game: Game
  round: Round
  roundIndex: number
  seat: Player
  due: (key: string, delayMs: () => number) => boolean
}) => {
  const challenge = round.groupChallenge

  // A classic round behind a briefing: the ready ack comes
  // first, and the composed answer only once the clock has stamped.
  const briefed = currentBriefedClassic(game)
  if (briefed?.state.briefing) {
    if (!briefed.state.order.includes(seat.id) || briefed.state.ready.includes(seat.id)) return
    if (
      due(`classic-ready:${roundIndex}:${seat.id}`, () => rollMs(BOT_READY_MS, BOT_READY_JITTER_MS))
    ) {
      dispatchClassicReady(ctx, seat.id)
    }
    return
  }

  // Classic rounds: one composed answer, banked through the shared scorer.
  if (isClassicGroupRound(challenge)) {
    if (round.groupAnswers[seat.id]) return
    if (due(`${seat.id}:${seat.cursor.subject}`, () => classicAnswerDelay(round))) {
      dispatchClassicAnswer(ctx, seat.cursor.seq)
    }
    return
  }

  const think = () => rollMs(BOT_TURN_THINK_MS, BOT_TURN_JITTER_MS)
  const readyBeat = () => rollMs(BOT_READY_MS, BOT_READY_JITTER_MS)

  // Turn-chain rounds (Border Chain, Atlas): dismiss the briefing, then play
  // the turn whenever the clock is the seat's.
  const chain = currentBorderChain(game) ?? currentAtlasChain(game)
  if (chain) {
    const { state } = chain
    if (state.finished || state.trap) return
    if (state.briefing) {
      if (!state.order.includes(seat.id) || state.ready.includes(seat.id)) return
      if (due(`chain-ready:${roundIndex}:${seat.id}`, readyBeat)) {
        dispatchChainReady(ctx, seat.id)
      }
      return
    }
    if (activePlayerId(state) !== seat.id) return
    if (due(`chain-move:${roundIndex}:${state.turn}`, think)) {
      dispatchChainMove(ctx, seat.id, state.turn)
    }
    return
  }

  const timeline = currentTimeline(game)
  if (timeline) {
    const { state } = timeline
    if (state.briefing) {
      if (!state.order.includes(seat.id) || state.ready.includes(seat.id)) return
      if (due(`timeline-ready:${roundIndex}:${seat.id}`, readyBeat)) {
        dispatchTimelineReady(ctx, seat.id)
      }
      return
    }
    if (state.finished) {
      // The browsable chronicle: the seat "reads", then acks the reveal.
      if (state.order.includes(seat.id) && !(state.revealDone ?? []).includes(seat.id)) {
        if (
          due(`timeline-ack:${roundIndex}:${seat.id}`, () =>
            rollMs(BOT_BROWSE_ACK_MS, BOT_BROWSE_ACK_JITTER_MS)
          )
        ) {
          dispatchTimelineAck(ctx, seat.id)
        }
      }
      return
    }
    if (state.revealing || activeTimelinePlayerId(state) !== seat.id) return
    if (due(`timeline:${roundIndex}:${state.turn}`, think)) {
      dispatchTimelinePlacement(ctx, seat.id, state.turn)
    }
    return
  }

  const heritage = currentHeritageHunt(game)
  if (heritage) {
    const { state } = heritage
    if (state.finished || state.revealing) return
    if (!state.order.includes(seat.id) || state.pins[seat.id]?.[state.beat]) return
    if (due(`heritage:${roundIndex}:${state.beat}:${seat.id}`, think)) {
      dispatchHeritagePin(ctx, seat.id)
    }
    return
  }

  const unique = currentUniqueOrBust(game)
  if (unique) {
    const { state } = unique
    if (state.finished || !state.order.includes(seat.id)) return
    if (state.briefing) {
      if (state.ready.includes(seat.id)) return
      if (due(`unique-ready:${roundIndex}:${seat.id}`, readyBeat)) {
        dispatchUniqueReady(ctx, seat.id)
      }
      return
    }
    unique.categories.forEach((category, index) => {
      if (state.locked[seat.id]?.includes(category)) return
      if (
        due(`unique:${roundIndex}:${seat.id}:${category}`, () =>
          rollMs(BOT_UNIQUE_BASE_MS + index * BOT_UNIQUE_STAGGER_MS, BOT_UNIQUE_JITTER_MS)
        )
      ) {
        dispatchUniqueAnswer(ctx, seat.id, category)
      }
    })
    return
  }

  const sweep = currentCleanSweep(game)
  if (sweep) {
    const { state } = sweep
    if (state.finished || !state.order.includes(seat.id)) return
    if (state.briefing) {
      if (state.ready.includes(seat.id)) return
      if (due(`sweep-ready:${roundIndex}:${seat.id}`, readyBeat)) {
        dispatchSweepReady(ctx, seat.id)
      }
      return
    }
    if ((state.benched[seat.id] ?? 0) > Date.now()) return
    if (!sweepUnclaimed(sweep).length) return
    // The stamp is consumed on fire, so each claim re-rolls its own gap —
    // a quicker seat sweeps faster, exactly like a human on a roll.
    if (
      due(`sweep:${roundIndex}:${seat.id}`, () =>
        rollMs(
          BOT_SWEEP_BASE_MS + (1 - botShare(game, seat.id)) * BOT_SWEEP_SPREAD_MS,
          BOT_SWEEP_JITTER_MS
        )
      )
    ) {
      dispatchSweepClaim(ctx, seat.id)
    }
    return
  }

  const government = currentGovernment(game)
  if (government) {
    const { state } = government
    if (state.finished) return
    if (state.briefing) {
      if (state.ready.includes(seat.id)) return
      if (due(`government-ready:${roundIndex}:${seat.id}`, readyBeat)) {
        dispatchGovernmentReady(ctx, seat.id)
      }
      return
    }
    if (state.verdict) return
    if (state.picks[state.beat][seat.id] !== undefined) return
    if (due(`government:${roundIndex}:${state.turn}:${seat.id}`, think)) {
      dispatchGovernmentPick(ctx, seat.id, state.turn)
    }
    return
  }

  const manhunt = currentManhunt(game)
  if (manhunt) {
    const { state } = manhunt
    if (state.finished || isPreSonarRound(manhunt)) return
    if (!isManhuntParticipant(manhunt, seat.id)) return
    if (state.briefing) {
      if (state.ready.includes(seat.id)) return
      if (due(`manhunt-ready:${roundIndex}:${seat.id}`, readyBeat)) {
        dispatchManhuntReady(ctx, seat.id)
      }
      return
    }
    if (manhunt.despotId === seat.id) {
      if (state.despotReady || state.hop >= manhunt.turnCount) return
      if (due(`manhunt-plan:${roundIndex}:${state.turn}`, think)) {
        dispatchManhuntPlan(ctx, seat.id, state.turn)
      }
      return
    }
    if (hasActed(state, seat.id)) return
    // A bot reads the painted cut, never the leak itself: it acts only after
    // the analysis lands, so a human who knows the answer beats it. Hard
    // paints nothing, and its analysis stamp sits at the deadline.
    const sinceAnalysis = manhunt.showCandidates ? Math.max(0, state.analysisAt - Date.now()) : 0
    if (
      due(
        `manhunt-act:${roundIndex}:${state.turn}:${seat.id}`,
        () =>
          Math.max(sinceAnalysis, rollMs(BOT_TURN_THINK_MS, BOT_TURN_JITTER_MS)) +
          rollMs(BOT_MARKER_EXTRA_MS, BOT_TURN_JITTER_MS)
      )
    ) {
      dispatchManhuntAct(ctx, seat.id, state.turn)
    }
  }
}

/** Where in the classic play window this answer lands. Untimed kinds (a
 *  ranking being dragged, a sketch) carry the 3-minute AFK ceiling as their
 *  deadline, NOT a play window — a fraction of it read as bots stalling for
 *  a minute-plus on every ranking round (found live on the PR preview), so
 *  they get a flat human-ish think instead. */
const classicAnswerDelay = (round: Round): number => {
  if (!round.deadline || classicPlaySeconds(round.groupChallenge) === undefined) {
    return rollMs(BOT_UNTIMED_THINK_MS, BOT_UNTIMED_THINK_JITTER_MS)
  }
  const remaining = Math.max(0, round.deadline - Date.now())
  const [from, to] = BOT_CLASSIC_WINDOW
  return remaining * randomBetween(from, to)
}

// --- The AFK autopilot: the same brain, borrowed for a vacated human seat ---

/**
 * A player's socket dropped mid-race. After the grace window — long enough
 * that a refresh or a train tunnel never triggers it — the autopilot takes
 * the seat: the latch rides the snapshot (the table sees the badge), the
 * pump starts playing the seat, and the player's rejoin releases it.
 * Armed from the socket server's disconnect hook, drain-guarded there.
 */
/** When each seat's socket last (re)bound, keyed `${gameId}|${playerId}` —
 *  in-memory, stamped by join. A takeover armed by an OLD disconnect must
 *  die if the player reconnected inside the grace window, even when the
 *  fire-moment socket check catches them mid-refresh with no live socket. */
const seatPresenceAt = new Map<string, number>()

export const noteSeatPresence = (gameId: string, playerId: string) => {
  const key = `${gameId}|${playerId}`
  // Delete-before-set: Map.set on an existing key keeps its old insertion
  // slot, so without this a REFRESHED stamp could be the next one evicted
  // while dead games' stamps lived on. Stamps mean nothing past the grace
  // window, so the sweep keeps the map near-empty on its own.
  seatPresenceAt.delete(key)
  const now = Date.now()
  for (const [staleKey, at] of seatPresenceAt) {
    if (now - at > AUTOPILOT_GRACE_MS * 2) seatPresenceAt.delete(staleKey)
    else break
  }
  seatPresenceAt.set(key, now)
}

export const armAfkTakeover = (ctx: EngineContext, disconnectedSocketId: string) => {
  if (!brainEnabled) return
  const { gameId, playerId } = ctx.eventTarget
  const armedAt = Date.now()
  scheduleGameTask({ redis: ctx.redis, gameId }, AUTOPILOT_GRACE_MS, async () => {
    const server = useServerSideEvents(ctx)
    const game = await server.fetchGame(gameId)
    if (!game?.started) return
    const seat = game.players[playerId]
    if (!seat || seat.bot || seat.autopilot) return
    if (isTerminalStep(seat.cursor.step)) return
    // Reconnected at any point since this timer armed? Then the player was
    // never gone for the whole grace window — a rejoin mid-window followed
    // by an ordinary refresh at fire time must not read as AFK.
    if ((seatPresenceAt.get(`${gameId}|${playerId}`) ?? 0) > armedAt) return
    // Still gone? A reconnected tab holds a NEW socket bound to the same id.
    const sockets = await ctx.io.in(gameId).fetchSockets()
    const returned = sockets.some(
      other => other.data.playerId === playerId && other.id !== disconnectedSocketId
    )
    if (returned) return
    console.warn(`Autopilot taking over ${playerId} in ${gameId}`)
    // The covered span starts with the first round the BRAIN could earn:
    // crediting it with a round the human already answered — or a live
    // turn-engine round the human mostly played (those bank nothing until
    // settle, so "did they answer" is unknowable) — reads as a lie on the
    // catch-up card. Only a live classic the seat has NOT answered counts.
    const roundIndex = game.rounds.length - 1
    const live = latestRound(game)
    const creditable = isClassicGroupRound(live?.groupChallenge) && !live?.groupAnswers[playerId]
    seat.autopilot = { sinceRound: creditable ? Math.max(0, roundIndex) : game.rounds.length }
    await recordSeatEvent(ctx.redis, gameId, {
      kind: 'event',
      at: Date.now(),
      actor: 'server',
      event: 'autopilot-engage',
      data: { playerId, autopilot: seat.autopilot },
    })
    await server.updateGameState(game)
    server.emit({ event: 'update', game }, ctx.eventTarget)
    server.emit(
      {
        event: 'table-notice',
        kind: 'autopilot-engaged',
        playerId,
        entryId: `autopilot:${playerId}:${Date.now()}`,
        at: Date.now(),
      },
      ctx.eventTarget
    )
    armBotPump(ctx, game)
  })
}

/**
 * Restart/deploy recovery for pending takeovers, called from rearmLiveRound
 * (a rejoin is the recovery moment, as for every in-memory timer): any
 * non-bot, non-covered, non-terminal seat with NO live socket gets a fresh
 * grace window. Without this, a deploy — which disconnects every socket at
 * once with the drain guard deliberately arming nothing — left exactly the
 * seats the autopilot exists for uncovered for the rest of the game.
 */
export const rearmAfkTakeovers = (ctx: EngineContext, game: Game) => {
  if (!game.started) return
  void ctx.io
    .in(game.id)
    .fetchSockets()
    .then(sockets => {
      const seated = new Set(
        sockets.flatMap(socket => (socket.data.playerId ? [socket.data.playerId] : []))
      )
      for (const seat of Object.values(game.players)) {
        if (seat.bot || seat.autopilot || seated.has(seat.id)) continue
        if (isTerminalStep(seat.cursor.step)) continue
        armAfkTakeover(
          { ...ctx, eventTarget: { gameId: game.id, playerId: seat.id } },
          'rearm-sweep'
        )
      }
    })
    .catch(error => console.error(`AFK takeover rearm failed for ${game.id}`, error))
}

/**
 * The player is back (join is the ONE caller): clear the latch so every
 * pending bot act dies on its brain-seat guard, announce the return, and
 * hand the player their catch-up numbers. Mutates the join's own game copy —
 * the join's save carries it. Only rounds the brain actually BANKED count
 * (an in-flight round it never answered is not "played for you"), and a
 * winner checking their result gets no ceremony over the final standings.
 */
export const releaseAutopilot = (ctx: EngineContext, game: Game, seat: Player) => {
  if (!seat.autopilot) return
  const { sinceRound } = seat.autopilot
  delete seat.autopilot
  const covered = game.rounds.slice(sinceRound).filter(round => round.playerTurns[seat.id]?.points)
  const scored = covered.reduce(
    (sum, round) => sum + (round.playerTurns[seat.id]?.points?.scored ?? 0),
    0
  )
  const server = useServerSideEvents(ctx)
  console.warn(`Autopilot released for ${seat.id} in ${game.id} (${covered.length} rounds)`)
  // The table hears "back at the helm" either way — the notice renders only to
  // the OTHER seats, so a winner's return is still news to them.
  server.emit(
    {
      event: 'table-notice',
      kind: 'autopilot-reclaimed',
      playerId: seat.id,
      entryId: `autopilot:${seat.id}:${Date.now()}`,
      at: Date.now(),
    },
    ctx.eventTarget
  )
  // Only the ceremony is suppressed: a catch-up card over the final standings
  // reads as an interruption, not a summary.
  if (seat.cursor.step === 'victory') return
  server.emit(
    { event: 'autopilot-summary', playerId: seat.id, rounds: covered.length, scored },
    ctx.eventTarget
  )
}

// --- Acts: each one is its own queued task with a fresh fetch, and every ---
// --- mutation re-validates the state it was planned against — including  ---
// --- that the seat is STILL brain-played: a human reclaiming their seat  ---
// --- between plan and act kills the pending action here.                 ---

/**
 * Every bot act goes through the real client handler — the same validation a
 * human's event meets — and is recorded like one, so a replay can play the
 * seat back without running the brain.
 */
const botAct = async (ctx: EngineContext, eventData: ClientEventData) => {
  const { gameId, playerId } = ctx.eventTarget
  const receivedAt = Date.now()
  await recordSeatEvent(ctx.redis, gameId, {
    kind: 'event',
    at: receivedAt,
    actor: playerId,
    bot: true,
    event: eventData.event,
    data: eventData,
  })
  await SERVER_SIDE_EVENT_HANDLERS[eventData.event].handler({
    ...ctx,
    eventKey: eventData.event,
    eventData,
    receivedAt,
  })
}

const brainSeat = (game: Game, playerId: string): Player | undefined => {
  const seat = game.players[playerId]
  return seat && isBrainSeat(seat) ? seat : undefined
}

const dispatchCloseTutorial = (ctx: EngineContext, seq: number) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    const seat = brainSeat(fresh, ctx.eventTarget.playerId)
    if (seat?.cursor.seq !== seq) return
    await botAct(ctx, { event: 'close-tutorial', subject: seat.cursor.subject, seq })
  })
}

const dispatchClassicAnswer = (ctx: EngineContext, seq: number) => {
  const { playerId } = ctx.eventTarget
  scheduleEngineTask(ctx, 0, async (fresh, server) => {
    const round = latestRound(fresh)
    const seat = brainSeat(fresh, playerId)
    if (!round || !seat || seat.cursor.seq !== seq) return
    const roundIndex = fresh.rounds.length - 1
    if (!isClassicGroupRound(round.groupChallenge) || round.groupAnswers[playerId]) return

    // A kind whose window the seat opens itself (the play tap, Empire's buzz)
    // prices the answer off that stamp, so the bot opens it as it answers.
    let table = fresh
    if (seatWindowMsFor(round.groupChallenge) && seat.cursor.deadline === undefined) {
      await botAct(ctx, { event: 'round-play', subject: seat.cursor.subject, seq })
      const played = await server.fetchGame(ctx.eventTarget.gameId)
      if (!played) return
      table = played
    }
    const live = latestRound(table)
    if (!live) return
    const submission = await composeClassicSubmission(table, live, playerId, ctx.redis)
    if (!submission) return

    // Through the REAL submit handler, exactly like the gate and gauntlet
    // acts — the composer builds the answer, the wire handler owns the
    // protocol (subject guard, verdict hold, advance, every guard it grows
    // later). A private grade-and-advance copy here had already drifted once,
    // leaving a banked bot with no server-owned exit if the pump died.
    await botAct(ctx, {
      event: 'submit-group-challenge-answers',
      ...submission,
      subject: seat.cursor.subject,
      seq,
    })
    // The room's guess ticker: the seat audibly answered, nothing more —
    // and only if the handler actually BANKED it (a late submit its guards
    // refused must not put a phantom "answered" line beside an absent
    // scorecard). One re-fetch buys the honesty.
    const after = await server.fetchGame(ctx.eventTarget.gameId)
    if (!after?.rounds[roundIndex]?.groupAnswers[playerId]) return
    server.emit(
      {
        event: 'player-guessing',
        playerId,
        kind: 'presence',
        entryId: `${playerId}:${round.deadline ?? roundIndex}`,
        at: Date.now(),
      },
      ctx.eventTarget
    )
  })
}

const dispatchRevealDone = (
  ctx: EngineContext,
  event: 'round-reveal-done' | 'gate-reveal-done' | 'final-reveal-done',
  seq: number
) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    const seat = brainSeat(fresh, ctx.eventTarget.playerId)
    if (seat?.cursor.seq !== seq) return
    await botAct(ctx, { event, subject: seat.cursor.subject, seq })
  })
}

const dispatchScoresExit = (ctx: EngineContext, seq: number) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    const seat = brainSeat(fresh, ctx.eventTarget.playerId)
    if (seat?.cursor.seq !== seq) return
    await botAct(ctx, { event: 'enter-movement-phase', subject: seat.cursor.subject, seq })
  })
}

const dispatchChainReady = (ctx: EngineContext, playerId: string) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    if (currentBorderChain(fresh) || currentAtlasChain(fresh)) {
      await botAct(ctx, { event: 'chain-ready' })
    }
  })
}

const dispatchChainMove = (ctx: EngineContext, playerId: string, turn: number) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    const share = jitteredShare(botShare(fresh, playerId))
    const border = currentBorderChain(fresh)
    if (border) {
      const knows = Math.random() < share
      const isoCode = pickChainIso(borderChainOpenMoves(border, fresh), fresh, knows)
      if (!isoCode) return
      return botAct(ctx, { event: 'submit-chain-move', isoCode, turn })
    }
    const atlas = currentAtlasChain(fresh)
    if (atlas) {
      const open = atlasOpenMoves(atlas, fresh)
      if (Math.random() >= chainRecall(share, open.length)) {
        // Blank: the cord if it is still held, else the clock runs dry — a
        // wrong name never leaves a human's console either.
        if (canPullRipCord(atlas.state, playerId)) {
          return botAct(ctx, { event: 'pull-rip-cord', turn })
        }
        return
      }
      const isoCode = pickAtlasMove(
        open,
        atlasWalked(atlas.state),
        playableWorldCountries(fresh),
        share
      )
      if (!isoCode) return
      return botAct(ctx, { event: 'submit-chain-move', isoCode, turn })
    }
  })
}

/** A legal extension at the seat's level, a plausible wrong name below it.
 *  The engine is the judge either way — a wrong pick burns a strike through
 *  the same path a human's wrong name does. */
const pickChainIso = (
  open: ISOCountryCode[],
  game: Game,
  knows: boolean
): ISOCountryCode | undefined => {
  if (knows) return sample(open) ?? wrongPick(game, open)
  return wrongPick(game, open) ?? sample(open)
}

const wrongPick = (game: Game, not: readonly ISOCountryCode[]): ISOCountryCode | undefined =>
  sample(playableWorldCountries(game).filter(isoCode => !not.includes(isoCode)))

/**
 * When a bot answers its gate: a think beat, and on a timed gate no sooner
 * than the moment the clock reaches the share's mid-window fraction — the
 * server prices the leap off its own deadline, so the moment IS the leap.
 */
const gateActDelay = (game: Game, seat: Player): number => {
  const think = rollMs(BOT_TURN_THINK_MS, BOT_TURN_JITTER_MS)
  const challenge = seat.moves[0]?.challenge
  const clock = challenge?._type === 'individual-challenge' && gateClockFor(challenge.variant)
  const { deadline } = seat.cursor
  if (!clock || deadline === undefined) return think
  const share = botShare(game, seat.id)
  const remaining = GATE_REMAINING[0] + share * (GATE_REMAINING[1] - GATE_REMAINING[0])
  return Math.max(think, deadline - remaining * clock.seconds * 1000 - Date.now())
}

/**
 * A step-graded gate's play: the winning steps on a hit; on a miss the same
 * steps spoiled at their first step — a duel lost, a chain cut short, the
 * hand reversed, the other ruling or another band.
 */
const gateStepsFor = async (
  challenge: IndividualChallenge,
  pool: readonly ISOCountryCode[],
  hit: boolean
): Promise<string[]> => {
  const solved = (await solveGateSteps(challenge, pool)) ?? []
  if (hit) return solved
  switch (challenge.variant) {
    case 'higher-lower':
    case 'trend-duel': {
      const first = challenge.higherLower?.pairs[0] ?? challenge.trendDuels?.[0]
      const loser = first && (solved[0] === first.a ? first.b : first.a)
      return loser ? [loser] : []
    }
    case 'chronicle':
      return [...solved].reverse()
    case 'logo-politics': {
      const logo = challenge.partyLogo
      if (logo?.ask === 'ruling') {
        return [logo.rules ? LOGO_RULING_STEPS.out : LOGO_RULING_STEPS.governs]
      }
      return [sample((logo?.bands ?? []).filter(band => band !== logo?.band)) ?? '']
    }
    default:
      return []
  }
}

const dispatchGateAnswer = (ctx: EngineContext, seq: number) => {
  const { playerId } = ctx.eventTarget
  scheduleEngineTask(ctx, 0, async fresh => {
    // Composed INSIDE the task, from the fresh fetch — like every other act.
    const seat = brainSeat(fresh, playerId)
    const challenge = seat?.moves[0]?.challenge
    if (!seat || seat.cursor.seq !== seq || challenge?._type !== 'individual-challenge') return
    const share = jitteredShare(botShare(fresh, playerId))
    const hit = Math.random() < share
    // A MISS must actually miss: several variants accept more than one
    // country (a euro gate takes ~20, errata every culprit), so the miss
    // pool is filtered through the same verdict the grader uses — from the
    // dealt options where the gate has them, so the pick stays plausible.
    const missPool = (
      challenge.options?.length ? challenge.options : playableWorldCountries(fresh)
    ).filter(option => !isCorrectIndividualAnswer(challenge, option))
    const isoCode = hit ? challenge.country : (sample(missPool) ?? challenge.country)
    const steps = isStepGraded(challenge)
      ? await gateStepsFor(challenge, playableWorldCountries(fresh), hit)
      : undefined
    try {
      await botAct(ctx, {
        event: 'submit-individual-challenge-answer',
        isoCode,
        ...(steps ? { steps } : {}),
        subject: seat.cursor.subject,
        seq,
      })
    } catch (error) {
      console.warn(`Bot gate answer rejected for ${playerId}`, error)
    }
  })
}

// --- Engine arms: each composes its move off the fresh fetch and plays it ---
// --- through the wire handler, which owns every guard a human meets.     ---

const dispatchTimelinePlacement = (ctx: EngineContext, playerId: string, turn: number) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    const challenge = currentTimeline(fresh)
    if (!challenge) return
    const { state } = challenge
    if (!mayPlaceTimeline(challenge, playerId, turn)) return
    const slug = drawnCard(state)
    const year = slug ? timelineEvent(slug)?.year : undefined
    if (year === undefined) return
    const { low, high } = correctSlotRange(placedYears(state.placed), year)
    const share = jitteredShare(botShare(fresh, playerId))
    const rightSlots = Array.from({ length: high - low + 1 }, (_, index) => low + index)
    const slot = Math.random() < share ? sample(rightSlots)! : low > 0 ? low - 1 : high + 1
    await botAct(ctx, {
      event: 'submit-timeline-placement',
      slot: Math.min(slot, state.placed.length),
      turn,
    })
  })
}

const dispatchTimelineAck = (ctx: EngineContext, playerId: string) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    await botAct(ctx, { event: 'timeline-reveal-done' })
  })
}

const dispatchHeritagePin = (ctx: EngineContext, playerId: string) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    const challenge = currentHeritageHunt(fresh)
    if (!challenge) return
    const { state } = challenge
    if (state.finished || state.revealing) return
    const target = PLACES[challenge.slugs[state.beat]]?.coordinates
    if (!target) return
    const share = jitteredShare(botShare(fresh, playerId))
    await botAct(ctx, {
      event: 'submit-heritage-pin',
      beat: state.beat,
      pin: pinScatter(target, challenge, share),
    })
  })
}

const dispatchUniqueReady = (ctx: EngineContext, playerId: string) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    if (currentUniqueOrBust(fresh)) await botAct(ctx, { event: 'unique-ready' })
  })
}

const dispatchUniqueAnswer = (ctx: EngineContext, playerId: string, category: UniqueCategoryId) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    const challenge = currentUniqueOrBust(fresh)
    if (!challenge || challenge.state.briefing || challenge.state.finished) return
    if (challenge.state.locked[playerId]?.includes(category)) return
    const registers = await uniqueRegisters()
    // Best-known first, cut before the rivers nobody at a table would name.
    const pool = uniqueEntriesForLetter(registers[category], challenge.letter).slice(
      0,
      BOT_UNIQUE_REACH
    )
    if (!pool.length) return
    // NEVER the answer-sheet side key: the sheet is hidden from rivals so
    // nobody can dodge a collision they cannot see, and a bot reading it
    // would win the mode's core gamble with information no human has. The
    // bot gambles like everyone else — a skilled seat leans away from the
    // head of the register (the obvious answers humans grab first), which
    // is exactly the human dodge, played on the same blind board.
    const share = jitteredShare(botShare(fresh, playerId))
    const deepCut = pool.slice(Math.min(pool.length - 1, Math.floor(pool.length / 3)))
    const entry = Math.random() < share ? (sample(deepCut) ?? sample(pool)) : sample(pool)
    if (!entry) return
    await botAct(ctx, { event: 'submit-unique-answer', category, id: entry.id })
  })
}

const dispatchTimelineReady = (ctx: EngineContext, playerId: string) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    if (currentTimeline(fresh)) await botAct(ctx, { event: 'timeline-ready' })
  })
}

const dispatchClassicReady = (ctx: EngineContext, playerId: string) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    const briefed = currentBriefedClassic(fresh)
    if (briefed) await botAct(ctx, { event: CLASSIC_READY_EVENTS[briefed._type] })
  })
}

const dispatchSweepReady = (ctx: EngineContext, playerId: string) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    if (currentCleanSweep(fresh)) await botAct(ctx, { event: 'sweep-ready' })
  })
}

const dispatchGovernmentReady = (ctx: EngineContext, playerId: string) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    if (currentGovernment(fresh)) await botAct(ctx, { event: 'government-ready' })
  })
}

const dispatchSweepClaim = (ctx: EngineContext, playerId: string) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    const challenge = currentCleanSweep(fresh)
    if (!challenge) return
    const free = sweepUnclaimed(challenge)
    if (!free.length) return
    const share = jitteredShare(botShare(fresh, playerId))
    // A rare stray (a non-member) benches the bot through the engine's own
    // path — the same cost a human's wrong tap pays.
    const isoCode =
      Math.random() < SWEEP_ACCURACY[0] + share * (SWEEP_ACCURACY[1] - SWEEP_ACCURACY[0])
        ? sample(free)
        : (wrongPick(fresh, [...challenge.members, ...(challenge.offBoard ?? [])]) ?? sample(free))
    if (!isoCode) return
    await botAct(ctx, { event: 'submit-sweep-claim', isoCode })
  })
}

const dispatchGovernmentPick = (ctx: EngineContext, playerId: string, turn: number) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    const challenge = currentGovernment(fresh)
    if (!challenge) return
    const { state } = challenge
    if (state.finished || state.verdict || state.turn !== turn) return
    if (state.picks[state.beat][playerId] !== undefined) return
    const answers = await ctx.redis.get<GovernmentAnswers>(
      governmentKey(fresh.id, fresh.rounds.length - 1)
    )
    if (!answers) return
    const share = jitteredShare(botShare(fresh, playerId))
    const hit = Math.random() < share
    let pick: GovernmentAnswer | undefined
    switch (state.beat) {
      case 'party': {
        const names = challenge.options.map(option => option.name)
        pick = {
          party: hit
            ? answers.governingParty
            : (sample(names.filter(name => name !== answers.governingParty)) ??
              answers.governingParty),
        }
        break
      }
      case 'seats': {
        pick = {
          seats: hit
            ? answers.governingSeats
            : (sample(challenge.blocks.filter(block => block !== answers.governingSeats)) ??
              answers.governingSeats),
        }
        break
      }
      case 'sides': {
        // 'backing' grades as 'government' — the same fold scoreBeat applies.
        pick = {
          sides: Object.fromEntries(
            challenge.sorted.map(name => {
              const truth = answers.standings[name] === 'opposition' ? 'opposition' : 'government'
              const flip = truth === 'opposition' ? 'government' : 'opposition'
              return [name, Math.random() < share ? truth : flip]
            })
          ),
        }
        break
      }
    }
    if (pick) await botAct(ctx, { event: 'submit-government-pick', turn, pick })
  })
}

const dispatchManhuntReady = (ctx: EngineContext, playerId: string) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    if (currentManhunt(fresh)) await botAct(ctx, { event: 'manhunt-ready' })
  })
}

/** The bot despot: an untouched vault in reach tempts it half the time;
 *  otherwise it runs from wherever this beat's markers landed, then leaks
 *  whichever truth keeps the widest set. */
const dispatchManhuntPlan = (ctx: EngineContext, playerId: string, turn: number) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    const challenge = currentManhunt(fresh)
    if (!challenge || challenge.despotId !== playerId) return
    const { state } = challenge
    if (state.finished || state.briefing || state.despotReady || state.turn !== turn) return
    const secret = await fetchManhuntSecret(ctx.redis, fresh.id, fresh.rounds.length - 1)
    const from = secret?.trail[secret.trail.length - 1]
    if (!secret || !from) return
    const known = huntCandidates(challenge, fresh)

    const plan = secret.plan?.turn === turn ? secret.plan : undefined
    if (plan) {
      const widths = leakWidths(known, plan.kind, plan.options, fresh)
      const index = widths.indexOf(Math.max(...widths))
      await botAct(ctx, { event: 'submit-manhunt-leak', index: Math.max(0, index), turn })
      return
    }

    const moves = legalManhuntMoves(from, state.favoursLeft, fresh)
    const vault = moves.ground.find(isoCode =>
      isSheltered(isoCode, challenge.vaults, secret.looted)
    )
    if (vault && Math.random() < 0.5) {
      await botAct(ctx, { event: 'submit-manhunt-move', isoCode: vault, turn })
      return
    }
    const markers = [...Object.values(state.claims), ...Object.values(state.pings)]
    const clearance = (isoCode: ISOCountryCode) =>
      Math.min(99, ...markers.map(marker => bordersBetween(marker, isoCode, fresh) ?? 99))
    const best = shuffleArray([...moves.ground]).sort((a, b) => clearance(b) - clearance(a))[0]
    const isoCode = best ?? randomManhuntMove(from, state.favoursLeft, fresh).isoCode
    // Cornered somewhere only a favour leaves: the move kind resolves it.
    await botAct(ctx, { event: 'submit-manhunt-move', isoCode, turn })
  })
}

/** An honest detective hunting its OWN replay (the public record plus its
 *  own readings): it pings inside that set until the set is small, then
 *  stakes out a free country in it — never a vault while anything else is
 *  open. Now and then it serves a subpoena too. */
const dispatchManhuntAct = (ctx: EngineContext, playerId: string, turn: number) => {
  scheduleEngineTask(ctx, 0, async fresh => {
    if (!brainSeat(fresh, playerId)) return
    const challenge = currentManhunt(fresh)
    if (!challenge || !challenge.state.detectives.includes(playerId)) return
    const { state } = challenge
    if (state.finished || state.briefing || state.turn !== turn) return
    if (hasActed(state, playerId)) return
    const secret = await fetchManhuntSecret(ctx.redis, fresh.id, fresh.rounds.length - 1)
    const mine = huntCandidates(challenge, fresh, secret?.readings[playerId] ?? [])
    const open = mine.filter(
      isoCode => !claimantOf(state, isoCode) && !challenge.vaults.includes(isoCode)
    )
    const stakeoutsLeft = Object.keys(state.claims).length < challenge.claimsPerBeat
    const lastBeat = state.hop >= challenge.turnCount
    const pounce = stakeoutsLeft && open.length && (open.length <= MANHUNT_POUNCE_AT || lastBeat)
    const target = sample(pounce ? open : mine.length ? mine : open)
    if (target) {
      const marker = { isoCode: target, turn }
      await botAct(
        ctx,
        pounce
          ? { event: 'submit-manhunt-claim', ...marker }
          : { event: 'submit-manhunt-ping', ...marker }
      )
    }

    if (canServeSubpoena(challenge, playerId)) {
      if (Math.random() < 0.3) {
        const topic = sample(MANHUNT_SUBPOENA_TOPICS)!.id
        await botAct(ctx, { event: 'submit-manhunt-subpoena', topic, turn })
      }
    }
  })
}

const dispatchFinalAnswer = (ctx: EngineContext, seq: number) => {
  const { playerId } = ctx.eventTarget
  scheduleEngineTask(ctx, 0, async fresh => {
    // Composed INSIDE the task, from the fresh fetch — like every other act.
    const seat = brainSeat(fresh, playerId)
    const item = seat?.moves[0]?.challenge
    if (!seat || seat.cursor.seq !== seq || item?._type !== 'final-challenge') return
    const question = item.challenges[0]
    if (!question) return
    const share = jitteredShare(botShare(fresh, playerId))
    const submittedAnswer = await finalAnswerFor(question, share, fresh, seat.cursor.deadline)
    if (!submittedAnswer) return
    try {
      // A timed stage is graded on the names the server took in time, so the
      // bot lights each one as a player would before it submits.
      for (const name of litNames(submittedAnswer)) {
        await botAct(ctx, { event: 'final-light', name, subject: seat.cursor.subject, seq })
      }
      await botAct(ctx, {
        event: 'submit-final-challenge-answer',
        submittedAnswer,
        subject: seat.cursor.subject,
        seq,
      })
    } catch (error) {
      console.warn(`Bot final answer rejected for ${playerId}`, error)
    }
  })
}

const litNames = (answer: FinalChallengeAnswer): string[] => {
  switch (answer._type) {
    case 'sunset-blitz-challenge':
      return answer.namedCountries
    case 'city-nocturne-challenge':
      return answer.namedCities
    default:
      return []
  }
}

/**
 * A well-formed answer for EVERY gauntlet question kind — correct with the
 * share's probability, an honest miss otherwise. Misses stay INSIDE the
 * question's own frame (a lineup pick, a dealt-window country, a near-miss
 * year): the handler refuses out-of-frame answers before consuming the
 * question, and a refused miss re-rolled forever means a bot that never
 * burns a life. Correctness comes from the same helpers the verdict uses.
 */
export const finalAnswerFor = async (
  question: FinalChallengeItem,
  share: number,
  game: Game,
  /** The stage's deadline: a timed stage only takes names still in time. */
  deadline?: number
): Promise<FinalChallengeAnswer | undefined> => {
  // Deferred like the submit handler's own import (its comment is the rule):
  // the gauntlet library statically pulls the fat data chunks, and a static
  // edge from the socket middleware graph ballooned the server build past
  // the CI heap ceiling (the pawn-replay job's OOM).
  const {
    acceptsFinalLight,
    boundaryScene,
    changeAccepted,
    changeDecade,
    madeAcceptedCountries,
    nocturneDealtCities,
    weighScalesPicks,
    yearbookYear,
  } = await import('~~/lib/challenges/final-challenge')
  const { birthOrder } = await import('~~/lib/birth-order')
  const { gatecrashers } = await import('~~/lib/gatecrashers')
  const wantCorrect = Math.random() < share
  const iso = (correctIso: ISOCountryCode | undefined, pool?: readonly ISOCountryCode[]) => {
    if (wantCorrect && correctIso) return correctIso
    const misses = (pool ?? playableWorldCountries(game)).filter(
      candidate => candidate !== correctIso
    )
    return sample(misses) ?? correctIso
  }
  switch (question._type) {
    case 'region-challenge': {
      const truth = COUNTRIES[question.country]?.region
      const region = wantCorrect && truth ? truth : sample(worldRegions)!
      return { _type: question._type, region }
    }
    case 'min-challenge':
    case 'max-challenge': {
      const pick = iso(question.country, question.lineup)
      return pick ? { _type: question._type, isoCode: pick } : undefined
    }
    case 'language-challenge': {
      const speakers = playableWorldCountries(game).filter(country =>
        speaksLanguage(country, question.language)
      )
      const pick = iso(sample(speakers))
      return pick ? { _type: question._type, isoCode: pick } : undefined
    }
    case 'made-challenge': {
      const accepted = madeAcceptedCountries(question.commodity)
      const pick = iso(sample([...accepted]))
      return pick ? { _type: question._type, isoCode: pick } : undefined
    }
    case 'treaty-challenge': {
      // The miss comes from the LINEUP — anything else is refused unheard.
      const pick = iso(question.holdout, question.lineup)
      return pick ? { _type: question._type, isoCode: pick } : undefined
    }
    case 'sunset-blitz-challenge': {
      const standing =
        deadline === undefined
          ? question.countries
          : question.countries.filter(isoCode =>
              acceptsFinalLight(question, game.difficulty, deadline, isoCode, Date.now())
            )
      return {
        _type: question._type,
        namedCountries: quotaPicks(standing, sunsetQuota(question), wantCorrect),
      }
    }
    case 'city-nocturne-challenge': {
      return {
        _type: question._type,
        namedCities: quotaPicks([...nocturneDealtCities(question)], question.quota, wantCorrect),
      }
    }
    case 'birth-order-challenge': {
      const order = birthOrder(question)
      return { _type: question._type, isoCodes: wantCorrect ? order : order.reverse() }
    }
    case 'gatecrashers-challenge': {
      const crashers = gatecrashers(question)
      return {
        _type: question._type,
        isoCodes: wantCorrect
          ? crashers
          : question.lineup.filter(isoCode => !crashers.includes(isoCode)),
      }
    }
    case 'scales-challenge': {
      // Search the pool for a balancing set the same way a player eyeballs
      // one — bounded tries, judged by the verdict's own scale.
      if (wantCorrect) {
        const pool = playableWorldCountries(game).filter(country => country !== question.target)
        for (let attempt = 0; attempt < 120; attempt++) {
          const picks = sampleMany(pool, randomInt(1, question.maxPicks))
          if (weighScalesPicks(question, picks)?.balanced) {
            return { _type: question._type, isoCodes: picks }
          }
        }
      }
      const miss = wrongPick(game, [question.target])
      return { _type: question._type, isoCodes: miss ? [miss] : [] }
    }
    case 'endonym-challenge': {
      // Positional: right beats where the roll says so, shuffled elsewhere.
      const picks = question.countries.map(country =>
        Math.random() < share ? country : (wrongPick(game, [country]) ?? country)
      )
      return { _type: question._type, isoCodes: wantCorrect ? [...question.countries] : picks }
    }
    case 'diaspora-challenge': {
      const picks = question.accepted.map(options =>
        wantCorrect || Math.random() < share
          ? (sample(options) ?? wrongPick(game, [])!)
          : (wrongPick(game, options) ?? sample(options)!)
      )
      return { _type: question._type, isoCodes: picks }
    }
    case 'yearbook-challenge': {
      const year = yearbookYear(question)
      if (year === undefined) return undefined
      const spread = Math.max(1, question.tolerance)
      const offset = wantCorrect
        ? Math.round(randomBetween(-question.tolerance, question.tolerance))
        : (question.tolerance + randomInt(1, Math.ceil(spread * 3))) *
          (Math.random() < 0.5 ? -1 : 1)
      return { _type: question._type, year: year + offset }
    }
    case 'boundary-challenge': {
      const scene = boundaryScene(question.countries)
      if (!scene) return undefined
      // A correct trace follows the real line; a miss walks a parallel
      // offset far enough outside the tolerance band to grade wrong.
      const drift = wantCorrect ? 0 : scene.span * question.tolerance * 3
      const drawn = scene.line.map(([x, y]) => [x + drift, y + drift] as [number, number])
      return { _type: question._type, drawn }
    }
    case 'change-challenge': {
      const accepted = changeAccepted(question)
      const pick = iso(sample(accepted))
      if (!pick) return undefined
      const decade = changeDecade(question)
      if (question.decadeTolerance === undefined || decade === undefined) {
        return { _type: question._type, isoCode: pick }
      }
      const decadeGuess = wantCorrect ? decade : decade + (question.decadeTolerance + 1) * 10
      return { _type: question._type, isoCode: pick, decade: decadeGuess }
    }
  }
  return undefined
}

/**
 * A bot's run at the crowd: each group it knows (at its share) goes down first,
 * then it guesses the rest blind until the board fills or its strikes run out.
 */
const botPlacements = (board: CompositionBoard, share: number): CompositionPlacement[] => {
  const attempts: CompositionPlacement[] = board.key
    .map((isoCode, slot) => ({ isoCode, slot }))
    .filter(() => Math.random() < share)
  const ruledOut = new Set<string>()
  for (;;) {
    const replay = replayPlacements(board, attempts)
    if (replay.over) break
    const standing = new Set(Object.values(replay.placed))
    const open = board.key.map((_, slot) => slot).filter(slot => !replay.placed[slot])
    const move = sample(
      board.key
        .filter(isoCode => !standing.has(isoCode))
        .flatMap(isoCode => open.map(slot => ({ isoCode, slot })))
        .filter(({ isoCode, slot }) => !ruledOut.has(`${isoCode}:${slot}`))
    )
    if (!move) break
    ruledOut.add(`${move.isoCode}:${move.slot}`)
    attempts.push(move)
  }
  return attempts
}

// --- The classic submission composer: one probe grade surfaces the mode's ---
// --- correct set, then the seat's share decides how much of it lands.     ---

/**
 * Compose a skill-scaled submission for any classic kind. The probe grade
 * (absent, never banked) surfaces the same `correct` set the scorecard will
 * show, so the composed answer can never contain a subject the round never
 * had — the harness's rival trick (settle-group-round.ts), server-side.
 */
export const composeClassicSubmission = async (
  game: Game,
  round: Round,
  playerId: string,
  redis?: EngineContext['redis']
): Promise<GroupSubmission | undefined> => {
  let correct: ISOCountryCode[]
  try {
    const probe = await gradeGroupAnswer({
      game,
      round,
      playerId,
      submission: ABSENT_SUBMISSION,
      absent: true,
    })
    // A round that never dealt to this seat grades absent as a potless 0/0
    // (the late-joiner shape) — a REAL submission would throw, so compose
    // nothing and let the settle bank the absence.
    if (!probe.scoring.maximum && !(probe.answer.correct ?? []).length) return undefined
    correct = probe.answer.correct ?? []
  } catch {
    // Same seat, harder shape: the probe itself refused. Nothing to compose.
    return undefined
  }

  const share = jitteredShare(botShare(game, playerId))
  const hit = Math.random() < share
  const challenge = round.groupChallenge
  const kind = roundChallengeKind(challenge)
  /**
   * Whether a priced answer lands. The grader prices it off its own clock, and
   * a bot answers mid-window on purpose (never racing a human off the line), so
   * a landed buzz is already worth less than the pot: rolling the bare share
   * would spend it twice. The odds rise by what the moment costs, capped at
   * certain — only a seat whose share exceeds what the moment still pays
   * realizes less than its dial.
   */
  const lands = async (landed: GroupSubmission, pot?: number): Promise<boolean> => {
    const { scoring } = await gradeGroupAnswer({
      game,
      round,
      playerId,
      submission: landed,
      seat: game.players[playerId]?.cursor,
      redis,
    })
    const outOf = pot ?? scoring.maximum
    const worth = outOf ? scoring.scored / outOf : 0
    return worth > 0 && Math.random() < Math.min(1, share / worth)
  }

  switch (kind) {
    case 'silhouette':
    case 'anthem-buzz':
    case 'stat-detective':
    case 'flashpoint':
    case 'capital-guess':
    case 'flag-palette':
    case 'tongue-buzz': {
      // Tongues: any speaker wins — the correct set is the whole membership.
      const target = kind === 'tongue-buzz' ? sample(correct) : correct[0]
      if (!target) return { ranking: [] }
      const landed = { ranking: [target] }
      if (await lands(landed)) return landed
      const miss = wrongPick(game, correct)
      return miss ? { ranking: [miss] } : { ranking: [] }
    }
    case 'unmask': {
      // The subject lives in the side key; the probe's `correct` is empty by
      // design, so the bot reads the file the grader will grade against.
      const file = redis
        ? await fetchUnmaskFile(redis, game.id, game.rounds.indexOf(round))
        : undefined
      if (!file) return { ranking: [] }
      const landed = { ranking: [file.country] }
      if (await lands(landed)) return landed
      // A miss accuses a suspect still lit — the only accusation a human can make.
      const unmask = expectChallengeType(challenge, 'unmask-challenge')
      const shown =
        round.playStartsAt === undefined
          ? 0
          : unmaskRungsShown(unmask, Math.max(0, Date.now() - round.playStartsAt))
      const field = file.fields[shown - 1] ?? unmask.suspects
      const miss = sample(field.filter(isoCode => isoCode !== file.country))
      return miss ? { ranking: [miss] } : { ranking: [] }
    }
    case 'pyramid-scheme': {
      // A miss spends both guesses on decoys: a second-try hit would pay on
      // top of the roll and overshoot the dial.
      const deal = expectChallengeType(challenge, 'pyramid-scheme-challenge')
      if (!deal.options) return { ranking: [] }
      const landed = { ranking: [deal.country] }
      if (await lands(landed)) return landed
      const decoys = deal.options.filter(option => option !== deal.country)
      return { ranking: sampleMany(decoys, deal.maximumGuesses) }
    }
    case 'composition': {
      const { board } = await compositionBoardOf(
        expectChallengeType(challenge, 'composition-challenge')
      )
      return { ranking: [], composition: { placements: botPlacements(board, share) } }
    }
    case 'ground-plan': {
      const plan = expectChallengeType(challenge, 'ground-plan-challenge')
      const landed = { ranking: [plan.country], cities: [plan.city] }
      if (await lands(landed)) return landed
      const miss = wrongPick(game, correct)
      return miss ? { ranking: [miss] } : { ranking: [] }
    }
    case 'two-truths': {
      // A seat stamps what it knows, guesses some of the rest wrong and leaves
      // the remainder blank. The right rate is solved so the net realizes the
      // dial, and capped so even a strong seat isn't a lock on the perfect-
      // sheet bonus it would bank before most humans.
      const verdicts = twoTruthsVerdicts(expectChallengeType(challenge, 'two-truths-challenge'))
      const right = clamp(
        (share / TWO_TRUTHS_TUNING.sheetShare + BOT_SHEET_WRONG) / (1 + BOT_SHEET_WRONG),
        0,
        BOT_SHEET_CERTAINTY
      )
      const wrong = BOT_SHEET_WRONG * (1 - right)
      return {
        ranking: [],
        sheet: verdicts.map(truth => {
          const roll = Math.random()
          if (roll < right) return stampFor(truth)
          return roll < right + wrong ? stampFor(!truth) : null
        }),
      }
    }
    case 'hot-cold': {
      // A probe trail: the colder the seat, the longer the wander. Every stray
      // is two points off the decay, so a cold seat wanders — but never so far
      // that finding the target stops being worth more than a warm seat's miss.
      const target = correct[0]
      if (!target) return { ranking: [] }
      const wander = Array.from({ length: Math.round((1 - share) * HOT_COLD_MAX_WANDER) }, () =>
        wrongPick(game, correct)
      ).filter((isoCode): isoCode is ISOCountryCode => !!isoCode)
      return { ranking: hit ? [...wander, target] : wander }
    }
    case 'trend-race': {
      // A miss backs a runner outside the places: the runner-up's cut would pay
      // on top of the roll.
      const { standings } = expectChallengeType(challenge, 'trend-race-challenge')
      const landed = { ranking: [standings[0]] }
      if (await lands(landed)) return landed
      const miss = sample(standings.slice(2))
      return { ranking: miss ? [miss] : [] }
    }
    case 'ghost-state': {
      const target = correct[0]
      if (!target) return { ranking: [] }
      // The scorer grades guess ZERO — a decoy in front of the answer throws
      // away the round the hit just won.
      if (hit) return { ranking: [target] }
      const miss = wrongPick(game, correct)
      return { ranking: miss ? [miss] : [] }
    }
    case 'empire': {
      const empire = expectChallengeType(challenge, 'empire-challenge')
      const named = { guessedId: empire.empireId }
      const buzzed = await lands(
        { ranking: [], empire: named },
        empirePots(empire.maximumPoints).name
      )
      return { ranking: takeShare(correct, share), ...(buzzed ? { empire: named } : {}) }
    }
    case 'name-that-water': {
      const water = expectChallengeType(challenge, 'name-water-challenge')
      return hit ? { ranking: [], water: [{ guessedId: water.featureId }] } : { ranking: [] }
    }
    case 'pin-landmark': {
      const pin = expectChallengeType(challenge, 'pin-landmark-challenge')
      const target = PLACES[pin.slug]?.coordinates
      if (!target) return { ranking: [] }
      return { ranking: [], pin: pinScatter(target, pin, share) }
    }
    case 'vintage': {
      const vintage = expectChallengeType(challenge, 'vintage-challenge')
      return { ranking: [], year: yearScatter(vintage, game.difficulty, share) }
    }
    case 'halve': {
      const halve = expectChallengeType(challenge, 'halve-challenge')
      return { ranking: [], lines: await halveScatter(halve, game.difficulty, share) }
    }
    case 'sketch': {
      // The grader scores the drawing itself: a hit traces the country's own
      // outline (the full pot), a miss scribbles a shape no country resembles.
      const sketch = expectChallengeType(challenge, 'sketch-challenge')
      const traced = hit ? await sketchTarget(sketch.country) : undefined
      return { ranking: [], sketch: sketchSubmission(traced ?? SKETCH_SCRIBBLE) }
    }
    case 'traversal': {
      // The route is graded whole: `optimalPath` carries its endpoints, so a
      // share-sized PREFIX can never bridge them and scores a flat zero. A hit
      // names the interior.
      const interior = correct.slice(1, -1)
      if (!interior.length) return { ranking: [] }
      if (hit) return { ranking: interior }
      // A miss must genuinely NOT bridge: drop a link and offer a stray in its
      // place. `slice(0, length - 1)` on a single-country interior keeps that
      // country — half of every easy deal is a 2-hop route, so a floored slice
      // handed those misses the full route and ~0.9 of the pot.
      const stray = wrongPick(game, correct)
      const short = interior.slice(0, interior.length - 1)
      return { ranking: stray ? [...short, stray] : short }
    }
    default: {
      // Every collect-a-set and ordered kind: a share-sized slice of the
      // correct set, order preserved (a prefix of a ranking or a path is a
      // plausible partial answer; aligned slices keep pair-scored kinds fair).
      return { ranking: takeShare(correct, share) }
    }
  }
}

/** A missed sketch: spokes from a centre, which no country's outline resembles. */
const SKETCH_SCRIBBLE: OutlinePoint[] = [
  [0, 0],
  [1, 0],
  [0, 0],
  [0, 1],
  [0, 0],
  [-1, 0],
  [0, 0],
  [0, -1],
  [0, 0],
  [0.7, 0.7],
  [0, 0],
  [-0.7, -0.7],
]

/** A quota-recall answer: the full quota on a hit, one short on a miss —
 *  the near-miss every list-recall final grades as a plain fail. */
const quotaPicks = <T>(pool: readonly T[], quota: number, wantCorrect: boolean): T[] =>
  sampleMany(pool, wantCorrect ? quota : Math.max(0, quota - 1))

const takeShare = (correct: readonly ISOCountryCode[], share: number): ISOCountryCode[] => {
  if (!correct.length) return []
  const take = Math.max(1, Math.round(correct.length * share))
  return correct.slice(0, take)
}

/** `pinScatter` for a line: slid off the true halving by the miss that pays the share. */
const halveScatter = async (
  challenge: HalveChallenge,
  difficulty: GameDifficulty,
  share: number
): Promise<HalveLine[]> => {
  const scene = await loadHalveScene(challenge.region)
  const { perfect, zero } = HALVE_TUNING[difficulty]
  const span = zero - perfect
  return challenge.cuts.map(stats => {
    const angle = randomBetween(0, Math.PI)
    const slant: HalveLine = [
      [0, 0],
      [Math.cos(angle) * 100, Math.sin(angle) * 100],
    ]
    const jitter = span * PIN_SCATTER_BAND
    const miss = perfect + (1 - share) * span
    const off = Math.max(0, randomBetween(miss - jitter, miss + jitter))
    return slideToShare(
      scene.fields[stats[0]!],
      stats.length > 1 ? halveIdealLine(scene, stats, slant)! : slant,
      0.5 + sample([-1, 1])! * off
    )
  })
}

/** `pinScatter` on a timeline: thrown that many years outside the dealt
 *  map's run that the taper pays exactly the share, early or late at random. */
const yearScatter = (challenge: VintageChallenge, difficulty: GameDifficulty, share: number) => {
  const { grace, zeroAt } = VINTAGE_TUNING[difficulty]
  const span = zeroAt - grace
  const missYears = grace + (1 - share) * span
  const jitter = span * PIN_SCATTER_BAND
  const thrown = Math.round(Math.max(0, randomBetween(missYears - jitter, missYears + jitter)))
  const [from, to] = sample(vintageRuns(challenge))!
  return sample([from - thrown, to + thrown])!
}

/**
 * A bot's pin throw — ONE inverse of the scorer's distance taper for both
 * pin surfaces (Heritage Hunt beats, the pin-landmark classic): the share
 * interpolates the miss radius between a bullseye and just inside the zero
 * ring, the bearing is anyone's guess, like a real pin.
 */
const pinScatter = (
  target: LatLng,
  ring: { perfectDistanceKm: number; zeroDistanceKm: number },
  share: number
): LatLng => {
  // The taper pays `1 − (d − perfect) / span`, so the radius that prices at
  // the share is exactly this — no fudge factor, or the throw is worth more
  // than the seat earned.
  const span = ring.zeroDistanceKm - ring.perfectDistanceKm
  const missKm = ring.perfectDistanceKm + (1 - share) * span
  // Scatter SYMMETRICALLY around it: drawing uniformly inside the radius (the
  // old `missKm * Math.random()`) lands most throws near the bullseye and had
  // easy seats pinning better than hard ones nominally could.
  const jitter = span * PIN_SCATTER_BAND
  const thrownKm = Math.max(0, randomBetween(missKm - jitter, missKm + jitter))
  return offsetKm(target, thrownKm, randomBetween(0, 360))
}
