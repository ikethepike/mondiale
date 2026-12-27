import { DUEL_RACE_MS } from '~~/lib/gate-timing'
import {
  FINAL_QUESTION_CAP_MS,
  finalOpeningMs,
  GATECRASHERS_CAP_MS,
  SERVER_CONTROLLED_CAPS,
  TIMEOUT_SLACK_MS,
} from '~~/lib/round-beats'
import { sunsetDarkCount, sunsetSchedule, sunsetSeconds } from '~~/lib/sunset-pace'
import type { FinalChallenge, FinalChallengeItem } from '~~/types/challenges/final-challenge.type'
import type { GameDifficulty } from '~~/types/game.types'
import type { SeatCursor } from '~~/types/seat.types'

/** The camera's flight onto a map stage before its clock starts running. */
export const FINAL_STAGE_LEAD_MS = 1500

/** The podium's race to the real values, then time to read them. */
export const PODIUM_REVEAL_MS = DUEL_RACE_MS + 1700

/** The stat question answered on a podium of flags; undefined when the map answers. */
export const podiumOf = (item: FinalChallengeItem | undefined) =>
  (item?._type === 'min-challenge' || item?._type === 'max-challenge') && item.lineup
    ? { accessorId: item.accessorId, lineup: item.lineup }
    : undefined

/** `gateVerdictLeadMs` for the gauntlet: how long the question plays its own
 *  verdict before the result card. An unanswered one has nothing to play. */
export const finalVerdictLeadMs = (
  item: FinalChallengeItem | undefined,
  answered: boolean
): number => (answered && podiumOf(item) ? PODIUM_REVEAL_MS : 0)

/** The clock a gauntlet stage paces and draws itself, or undefined for a
 *  question that only runs against the shared answer cap. */
export const finalStageSeconds = (
  item: FinalChallengeItem,
  difficulty: GameDifficulty
): number | undefined => {
  switch (item._type) {
    case 'city-nocturne-challenge':
      return item.durationSeconds
    case 'yearbook-challenge':
      return item.headlines.length * item.secondsPerHeadline
    case 'sunset-blitz-challenge':
      return sunsetSeconds(item.countries.length, difficulty)
    default:
      return undefined
  }
}

/**
 * Whether a name a timed stage took reached the server in time, at server time
 * `at` less the wire's `TIMEOUT_SLACK_MS`: Sunset Blitz's country until the
 * night takes it (`sunsetDarkCount` off the stage's own start, the schedule
 * the view darkens by), City Nocturne's city until the stage clock runs out.
 */
export const finalLightInTime = (
  item: FinalChallengeItem,
  difficulty: GameDifficulty,
  deadline: number | undefined,
  name: string,
  at: number
): boolean => {
  const seconds = finalQuestionSeconds(item, difficulty)
  if (deadline === undefined || seconds === undefined) return false
  const moment = at - TIMEOUT_SLACK_MS
  switch (item._type) {
    case 'sunset-blitz-challenge': {
      const turn = item.countries.findIndex(isoCode => isoCode === name)
      const elapsed = (moment - (deadline - seconds * 1000)) / 1000
      return (
        turn >= 0 &&
        turn >= sunsetDarkCount(sunsetSchedule(item.countries.length, difficulty), elapsed)
      )
    }
    case 'city-nocturne-challenge':
      return moment <= deadline
    default:
      return false
  }
}

/** Whether a stage's own clock submitted the answer, not the player: nothing
 *  was ever lit (a lost Sunset ends before its deadline), or the time was up. */
export const finalStageRanOut = (
  item: FinalChallengeItem,
  difficulty: GameDifficulty,
  { deadline, lit }: Pick<SeatCursor, 'deadline' | 'lit'>,
  at: number
): boolean => {
  if (finalStageSeconds(item, difficulty) === undefined) return false
  const lights = item._type === 'sunset-blitz-challenge' || item._type === 'city-nocturne-challenge'
  if (lights && !lit?.length) return true
  return deadline !== undefined && at >= deadline - TIMEOUT_SLACK_MS
}

const answerCapMs = (item: FinalChallengeItem): number =>
  item._type === 'gatecrashers-challenge' ? GATECRASHERS_CAP_MS : FINAL_QUESTION_CAP_MS

/** Every gauntlet question's answer window in seconds. */
export const finalQuestionSeconds = (
  item: FinalChallengeItem,
  difficulty: GameDifficulty
): number | undefined =>
  finalStageSeconds(item, difficulty) ??
  (SERVER_CONTROLLED_CAPS ? answerCapMs(item) / 1000 : undefined)

/** A question's deadline when it is released at `releasedAt` — its opening
 *  cards over — or undefined where nothing caps it. */
export const finalClockDeadline = (
  item: FinalChallengeItem | undefined,
  difficulty: GameDifficulty,
  releasedAt: number
): number | undefined => {
  const seconds = item ? finalQuestionSeconds(item, difficulty) : undefined
  return seconds === undefined ? undefined : releasedAt + FINAL_STAGE_LEAD_MS + seconds * 1000
}

/**
 * The question's answer window, stamped when it opens. It waits out the full
 * opening — a seat that dismisses its cards sooner releases the clock early
 * through `round-play`.
 */
export const finalQuestionDeadline = (
  item: FinalChallengeItem | undefined,
  difficulty: GameDifficulty,
  enteredAt: number,
  firstQuestion: boolean
): number | undefined =>
  finalClockDeadline(item, difficulty, enteredAt + finalOpeningMs(firstQuestion))

/** When the question's opening is spent: the release its clock was stamped from. */
export const finalOpeningEndsAt = (
  item: FinalChallengeItem | undefined,
  difficulty: GameDifficulty,
  cursor: Pick<SeatCursor, 'enteredAt' | 'deadline'>,
  firstQuestion: boolean
): number => {
  const seconds = item ? finalQuestionSeconds(item, difficulty) : undefined
  if (seconds === undefined || cursor.deadline === undefined) {
    return cursor.enteredAt + finalOpeningMs(firstQuestion)
  }
  return cursor.deadline - seconds * 1000 - FINAL_STAGE_LEAD_MS
}

/** The question's place in the run, 1-based: a replacement dealt for a missed
 *  last question re-asks that place, and the verdict's hold keeps its turn. */
export const finalQuestionNumber = (gauntlet: Pick<FinalChallenge, 'turn' | 'totalCount'>) =>
  Math.min(gauntlet.totalCount, (gauntlet.turn ?? 0) + 1)
