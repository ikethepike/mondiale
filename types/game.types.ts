import type { PLAYER_COLORS } from '~~/data/palette'
import type { LatLng } from '~~/lib/geo'
import type { TrendBacking } from '~~/lib/trend-race'
import {
  isValidChallengeOverrides,
  type ChallengeOverrides,
} from './challenges/challenge-groups.type'
import type { FinalChallenge } from './challenges/final-challenge.type'
import type {
  IndividualChallenge,
  IndividualChallengeAccessorId,
} from './challenges/individual-challenge.type'
import type { RoundChallenge } from './challenges/traversal-challenge.type'
import type { ISOCountryCode } from './geography.types'
import type { HalveLine } from './halve.types'
import type { Player } from './player.type'
import type { TwoTruthsSheet } from './two-truths.types'

export interface Game {
  id: string
  host: string
  /** Monotonic save counter, stamped by `updateGameState` on every write.
   *  The client drops any snapshot whose rev is strictly below the one it
   *  holds — a stale full replace must never regress rounds or pawns. Absent
   *  on games saved before the field existed: missing means always-apply. */
  rev?: number
  tiles: Tile[]
  rounds: Round[]
  started: boolean
  length: GameLength
  /** The board's regions; empty is the whole world. Kept in `boardRegions`
   *  order and free of duplicates — read through lib/variant, never by hand. */
  regions: BoardRegion[]
  difficulty: GameDifficulty
  /** Show opponents' guesses as they land. Absent on games created before the
   *  setting existed, so read it as `!== false` — never as truthy. */
  liveGuesses?: boolean
  /** Host tri-state for micro-nations (Vatican, Monaco…): absent = auto
   *  (follow the difficulty — in play on hard only), true/false = forced.
   *  Never read directly — resolve through lib/game-rules. */
  includeMicroNations?: boolean
  /** Host's per-group tri-state: absent key = auto (follow difficulty),
   *  true = force-enabled below its gate, false = off at any difficulty. */
  challengeOverrides?: ChallengeOverrides
  players: { [playerId: string]: Player }
  /** Host toggle: let latecomers watch a started game. Absent = off. */
  allowSpectators?: boolean
  /** Ids the host kicked from the lobby — joinVerdict refuses them at both
   *  doors for this game's lifetime. Public snapshot data: ids only. */
  lobbyKicks?: string[]
  /** Watchers, not competitors — never in `players`, never own a pawn.
   *  Populated only while `allowSpectators` is on. */
  spectators?: { [spectatorId: string]: Spectator }
  /** Epoch ms the next round is dealt and revealed, stamped in the save that
   *  settles the last seat. Nothing is dealt before then, so no saved round
   *  is ever withheld from the wire. */
  nextRoundAt?: number
}

export interface Spectator {
  id: string
  /** The round underway when they arrived. */
  joinedAtRound: number
}

export const gameDifficulties = ['easy', 'normal', 'hard'] as const
export type GameDifficulty = (typeof gameDifficulties)[number]

/** The configuration slice every pool and gate decision reads (lib/game-rules).
 *  A full Game satisfies it, so both ends of the wire share one shape. */
export type GameRules = Pick<Game, 'regions' | 'difficulty' | 'includeMicroNations'>

export interface PlayerMove {
  endTile: Tile
  challenge?: IndividualChallenge | FinalChallenge | SealedChallenge
}

/** The wire's stand-in for a gate the seat has not reached (`wireGame`):
 *  something waits on that tile, and nothing of what it asks. Never saved. */
export interface SealedChallenge {
  _type: 'sealed-challenge'
}

export interface PlayerTurn {
  points: {
    scored: number
    maximum: number
  }
  /** A failed gate this turn: where the walk was stopped and how many earned
   *  steps the failure forfeited. The reveal beats and forensics read this —
   *  without it a blocked walk is indistinguishable from a clean one. */
  blocked?: {
    atTile: number
    forfeitedSteps: number
  }
}

export interface Round {
  groupChallenge: RoundChallenge
  groupAnswers: { [playerId: string]: GroupChallengeAnswer } // Answers to the group challenge
  playerTurns: {
    [playerId: string]: PlayerTurn
  }
  /** Epoch ms the classic play window closes — stamped at the reveal by
   *  `startClassicClock` and read by the server's settle backstop. The turn
   *  engines keep their own `state.deadline` and leave this undefined;
   *  absent = not yet revealed. */
  deadline?: number
  /** Epoch ms the classic round's play starts — the reveal plus the
   *  interstitial's grace, stamped beside `deadline`. Every countdown and
   *  sub-beat a view shows is this plus its own schedule, read against the
   *  server clock. */
  playStartsAt?: number
}

export interface GroupChallengeAnswer {
  submitted: ISOCountryCode[]
  correct: ISOCountryCode[]
  /** Sketch rounds: the player's normalized drawing, for the reveal overlay. */
  sketch?: [number, number][]
  /** Pin-landmark rounds: where the player pinned, and by how far they missed.
   *  Both exist for the reveal — the score is already settled by then. */
  pin?: LatLng
  distanceKm?: number
  /** Ghosts-of-empires rounds: the beat-1 name verdict, for the scorecard.
   *  `id` keys EMPIRES; absent when the player never buzzed. */
  empireGuess?: { id?: string; correct: boolean }
  /** Government rounds: how each beat went, for the scorecard. The answers are
   *  party names and seat counts rather than countries, so they cannot ride
   *  `submitted`/`correct` — those are ISO codes by type. */
  governmentBeats?: { beat: 'party' | 'seats' | 'sides'; scored: number; maximum: number }[]
  /** Buzz rounds: the fraction the server priced a landed buzz on, for the
   *  reveal's buzz race. Absent when the player never landed one. */
  buzzAt?: number
  /** Vintage rounds: the year the player dated the map to. */
  year?: number
  /** Halve the World: the lines drawn, for the reveal. */
  lines?: HalveLine[]
  /** Unmask rounds: how many rungs were open when the accusation landed. The
   *  accused country stays off the snapshot — it would answer for the room. */
  unmaskRung?: number
  /** The Long Run: every country the seat backed, in order; the last one paid. */
  backings?: TrendBacking[]
  /** Two Truths rounds: the player's stamps, for the reveal's table tally. */
  sheet?: TwoTruthsSheet
}

export const gameVariants = [
  'world',
  'europe',
  'africa',
  'north-america',
  'south-america',
  'asia',
] as const
export type GameVariant = (typeof gameVariants)[number]
export const isValidGameVariant = (variant: unknown): variant is GameVariant => {
  return typeof variant === 'string' && gameVariants.includes(variant as GameVariant)
}

export type BoardRegion = Exclude<GameVariant, 'world'>
export const boardRegions = gameVariants.filter(
  (variant): variant is BoardRegion => variant !== 'world'
)
export const isValidBoardRegions = (regions: unknown): regions is BoardRegion[] =>
  Array.isArray(regions) &&
  new Set(regions).size === regions.length &&
  regions.every(region => boardRegions.includes(region))

export interface GameConfiguration {
  difficulty: GameDifficulty
  regions: BoardRegion[]
  length: GameLength
  liveGuesses: boolean
  /** Tri-state like the group overrides: absent = auto (difficulty decides). */
  includeMicroNations?: boolean
  challengeOverrides: ChallengeOverrides
}

export const isValidGameConfiguration = (data: unknown): data is GameConfiguration => {
  if (!data) return false
  if (typeof data !== 'object') return false
  const configuration = data as GameConfiguration
  // Values, not just key presence — game.difficulty indexes
  // DIFFICULTY_CONFIGURATION and drives every challenge gate, so an unknown
  // difficulty from a crafted payload would crash the dealer server-side.
  if (!isValidBoardRegions(configuration.regions)) return false
  if (!gameDifficulties.includes(configuration.difficulty)) return false
  if (!gameLengths.includes(configuration.length)) return false
  // FormData hands every field over as a string; the form must coerce first.
  if (typeof configuration.liveGuesses !== 'boolean') return false
  // Absent = auto (the difficulty decides); anything present must be a real
  // boolean or the dealer pools would resolve off a truthy string.
  if (
    configuration.includeMicroNations !== undefined &&
    typeof configuration.includeMicroNations !== 'boolean'
  ) {
    return false
  }

  return isValidChallengeOverrides(configuration.challengeOverrides)
}

export const gameLengths = ['short', 'medium', 'long'] as const
export type GameLength = (typeof gameLengths)[number]

export interface Tile {
  position: number
  type: 'normal' | 'final' | 'start' | IndividualChallengeAccessorId
}

export type PlayerColor = (typeof PLAYER_COLORS)[number]

export const isValidGame = (data: unknown): data is Game => {
  if (!data) return false
  if (typeof data !== 'object') return false

  return ['id', 'host', 'tiles', 'rounds', 'regions', 'players'].every(key =>
    Reflect.has(data, key)
  )
}
