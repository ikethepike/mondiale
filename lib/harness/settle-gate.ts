import { isCorrectIndividualAnswer } from '~~/lib/challenges'
import { gateVerdictLeadMs } from '~~/lib/gate-timing'
import { gradeGateSteps, isStepGraded, revealableGateSteps } from '~~/lib/gate-steps'
import { gatePot } from '~~/lib/scoring'
import { gateResultHoldMsFor, isBrowsableGateVariant } from '~~/lib/round-beats'
import { applySeatMove } from '~~/lib/seat-transitions'
import type { Game } from '~~/types/game.types'
import type { ISOCountryCode } from '~~/types/geography.types'

/** The preview harness's stand-in for the gate verdict: the real graders and
 *  hold, at the full pot — it runs no leap, so nothing prices the clock. */
export const settleGate = async (
  game: Game,
  meId: string,
  answer: { isoCode: ISOCountryCode; steps?: string[] }
): Promise<void> => {
  const me = game.players[meId]
  const challenge = me?.moves[0]?.challenge
  if (me?.cursor.step !== 'gate' || challenge?._type !== 'individual-challenge') return
  const correct = isStepGraded(challenge)
    ? await gradeGateSteps(challenge, answer.steps, game)
    : isCorrectIndividualAnswer(challenge, answer.isoCode)
  const { subject } = me.cursor
  applySeatMove(
    me,
    {
      step: 'gate-verdict',
      subject,
      holdUntil: Date.now() + gateResultHoldMsFor(challenge.variant) + gateVerdictLeadMs(challenge),
      verdict: {
        kind: 'gate',
        subject,
        correct,
        timedOut: false,
        submitted: answer.isoCode,
        gateSteps: revealableGateSteps(challenge, answer.steps),
        steps: correct ? gatePot(challenge.variant) : 0,
        browsable: isBrowsableGateVariant(challenge.variant),
      },
    },
    'event:submit-individual-challenge-answer'
  )
}
