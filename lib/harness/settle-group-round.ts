import {
  ABSENT_SUBMISSION,
  gradeGroupAnswer,
  type GroupSubmission,
} from '~~/lib/events/server/grade-group-answer'
import {
  briefingHolds,
  GROUP_SCORES_CAP_MS,
  isClassicGroupRound,
  revealBudgetMsFor,
  SERVER_CONTROLLED_CAPS,
  stampClassicClock,
} from '~~/lib/round-beats'
import { isChallengeOfType } from '~~/lib/rounds'
import { halveIdealLine, loadHalveScene } from '~~/lib/halve'
import { applySeatMove, ROUND_SETTLE_STEPS, seatSubject } from '~~/lib/seat-transitions'
import { stampFor } from '~~/lib/two-truths'
import { loadTwoTruthsAnswers } from '~~/lib/two-truths-answers'
import { loadVintageAnswers } from '~~/lib/vintage-answers'
import type { Game, Round } from '~~/types/game.types'
import type { ISOCountryCode } from '~~/types/geography.types'
import type { HalveLine } from '~~/types/halve.types'

/**
 * The preview harness's stand-in for the classic group-round settle.
 *
 * `/test-views` has no server, so a round used to end at the answer and every
 * scorecard needed its own hand-built scenario. This mirrors
 * `submit-group-challenge-answers.handler.ts` deliberately and minimally:
 * grade the table through the REAL scorer, bank answers and points onto the
 * round, hold the player on their verdict for the kind's reveal beat, then
 * move every seat to its scorecard through the same transition table the
 * server validates against.
 *
 * It is a stand-in, not a second engine: nothing here decides scoring, which
 * comes entirely from `gradeGroupAnswer`. It deliberately deals no moves: the
 * harness runs no board, and the scorecard reads only the round.
 */

/**
 * The reveal's classic clock, as `classic-rounds.ts` stamps it — the play
 * start after the card, the close after the play (plus any play-gate wait) —
 * so a dealt preview ticks instead of sitting on a full clock.
 */
export const stampMockClassicClock = (round: Round, now = Date.now()): Round => {
  if (isClassicGroupRound(round.groupChallenge) && !briefingHolds(round.groupChallenge)) {
    stampClassicClock(round, now)
  }
  return round
}

const HARNESS_SLANT: HalveLine = [
  [0, 0],
  [40, 100],
]

/** How many of the answer set a rival finds, so the scorecard is not a wall of
 *  zeros. Seeded off the seat index — stable across a re-deal, never random. */
const RIVAL_SHARES = [0.6, 0.3]

/**
 * The one place the harness INVENTS data. Grading a rival as absent pays zero
 * by design, which makes every scorecard unreadable for the layout work this
 * harness exists for. Instead give each rival a partially-correct submission
 * sliced from the round's own correct set, and grade THAT through the same
 * scorer — so the points are real even though the answer is synthetic.
 */
const rivalSubmission = (
  correct: readonly ISOCountryCode[],
  seat: number,
  runs?: [number, number][],
  verdicts?: boolean[],
  halving?: HalveLine[]
): GroupSubmission => {
  // A line round: one rival rules both lines true, the next only the first.
  if (halving) return { ranking: [], lines: seat % 2 ? halving.slice(0, 1) : halving }
  // A sheet round: one rival knows all but the last card, the next trusts everything.
  if (verdicts) {
    return {
      ranking: [],
      sheet: verdicts.map((truth, index) =>
        seat % 2 ? 'true' : index === verdicts.length - 1 ? null : stampFor(truth)
      ),
    }
  }
  // A year round: one rival dates it inside the band, the next a decade late.
  if (runs?.[0]) {
    const [from, to] = runs[0]
    return { ranking: [], year: seat % 2 ? to + 10 : from }
  }
  const share = RIVAL_SHARES[seat % RIVAL_SHARES.length] ?? 0.5
  const take = Math.max(1, Math.round(correct.length * share))
  return { ranking: [...correct].slice(0, take) }
}

export const settleGroupRound = async ({
  game,
  round,
  submission,
  meId,
  onSettled,
  redis,
  onHold,
}: {
  game: Game
  round: Round
  /** What the player actually answered, straight off the wire event. */
  submission: GroupSubmission
  meId: string
  /** Runs after the seats reach their scorecards, so the harness can re-render. */
  onSettled?: () => void
  /** The harness's stand-in for server-held round state (Composition's sheet). */
  redis?: Parameters<typeof gradeGroupAnswer>[0]['redis']
  /** Hands out the reveal's early exit, for a browsable kind's Continue. */
  onHold?: (leave: () => void) => void
}): Promise<void> => {
  // Once only: a redelivered submit must not re-score a settled round.
  if (round.groupAnswers[meId]) return

  const seats = Object.keys(game.players)

  const mine = await gradeGroupAnswer({
    game,
    round,
    playerId: meId,
    submission,
    seat: game.players[meId]?.cursor,
    redis,
  })
  round.groupAnswers[meId] = mine.answer
  round.playerTurns[meId] = { points: mine.scoring }

  // The correct set the mode just graded against — the rivals' answers are
  // sliced from it, so they can never contain a country the round never had.
  const correct = mine.answer.correct ?? []
  const vintageRuns = isChallengeOfType(round.groupChallenge, 'vintage-challenge')
    ? (await loadVintageAnswers())?.vintageRuns(round.groupChallenge)
    : undefined

  const verdicts = isChallengeOfType(round.groupChallenge, 'two-truths-challenge')
    ? (await loadTwoTruthsAnswers())?.twoTruthsVerdicts(round.groupChallenge)
    : undefined

  const halve = isChallengeOfType(round.groupChallenge, 'halve-challenge')
    ? round.groupChallenge
    : undefined
  const halveScene = halve && (await loadHalveScene(halve.region))
  const halving =
    halveScene && halve.cuts.map(stats => halveIdealLine(halveScene, stats, HARNESS_SLANT)!)

  let rivalSeat = 0
  for (const playerId of seats) {
    if (playerId === meId) continue
    // Play scenarios often deal only the pinned seat in (a ranking round's
    // `countriesPerPlayer`), and grading a seat the round never dealt to
    // throws. Fall back to the scorer's own absent path — the seat scores
    // zero, exactly as a real settle scores a player who never answered.
    let graded
    try {
      graded = await gradeGroupAnswer({
        game,
        round,
        playerId,
        submission: rivalSubmission(correct, rivalSeat++, vintageRuns, verdicts, halving),
      })
    } catch {
      graded = await gradeGroupAnswer({
        game,
        round,
        playerId,
        submission: ABSENT_SUBMISSION,
        absent: true,
      })
    }
    round.groupAnswers[playerId] = graded.answer
    round.playerTurns[playerId] = { points: graded.scoring }
  }

  const roundIndex = game.rounds.indexOf(round)
  const toScores = (playerId: string, cause: string) => {
    const player = game.players[playerId]
    if (!player || !ROUND_SETTLE_STEPS.includes(player.cursor.step)) return
    applySeatMove(
      player,
      {
        step: 'scores',
        subject: seatSubject.scores(roundIndex),
        deadline: SERVER_CONTROLLED_CAPS ? Date.now() + GROUP_SCORES_CAP_MS : undefined,
        walk: player.cursor.walk + 1,
        leg: 0,
      },
      cause
    )
  }
  for (const playerId of seats) {
    if (playerId !== meId) toScores(playerId, 'table:settle')
  }

  // Kinds with a reveal beat hold the player on their verdict while the view
  // plays its reveal; the hold's end is what moves them on.
  const hold = revealBudgetMsFor(round.groupChallenge)
  const me = game.players[meId]
  if (!hold || me?.cursor.step !== 'round') {
    toScores(meId, 'event:submit-group-challenge-answers')
    onSettled?.()
    return
  }
  const subject = me.cursor.subject
  applySeatMove(
    me,
    {
      step: 'round-verdict',
      subject,
      holdUntil: Date.now() + hold,
      verdict: {
        kind: 'round',
        subject,
        scored: mine.scoring.scored,
        maximum: mine.scoring.maximum,
      },
    },
    'event:submit-group-challenge-answers'
  )
  const leave = () => {
    if (me.cursor.subject !== subject) return
    toScores(meId, 'timer:verdict-hold')
    onSettled?.()
  }
  setTimeout(leave, hold)
  onHold?.(leave)
}
