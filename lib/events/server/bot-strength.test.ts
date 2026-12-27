import { describe, expect, it } from 'vitest'
import { DIFFICULTY_SHARE } from '~~/lib/bots'
import { pickTraversal } from '~~/lib/traversal'
import { CLAIMS } from '~~/data/claims.gen'
import { PLACES } from '~~/data/places.gen'
import type {
  GhostStateChallenge,
  GroundPlanChallenge,
  NeighbourBlitzChallenge,
  PyramidSchemeChallenge,
  TrendRaceChallenge,
  SilhouetteChallenge,
} from '~~/types/challenges/group-modes.type'
import type { TraversalChallenge } from '~~/types/challenges/traversal-challenge.type'
import type { Game, Round } from '~~/types/game.types'
import type { Player } from '~~/types/player.type'
import { randomBetween } from '~~/lib/arrays'
import {
  BOT_CLASSIC_WINDOW,
  classicPlaySeconds,
  FIRST_TURN_GRACE_MS,
  GROUND_PLAN_SECONDS_PER_LAYER,
  groundPlanSeconds,
  stampClassicClock,
} from '~~/lib/round-beats'
import { GROUND_PLAN_LAYERS } from '~~/lib/ground-plan'
import { gradeGroupAnswer } from './grade-group-answer'
import { composeClassicSubmission } from './bot-brain'

/**
 * The strength suite: `bot-brain.test.ts` pins the SHAPE of a composed answer,
 * which is why three kinds could ship scoring far under their dial — traversal
 * banked a flat zero, the buzz family spent its share twice, and the two
 * first-guess kinds graded their own decoy.
 *
 * Here every kind is composed many times at a fixed difficulty and graded
 * through the REAL scorer, then the mean realized fraction is held to a band
 * around the share the dial promised.
 */

/**
 * The all-or-nothing kinds (one pick, full pot or nothing) carry the most
 * per-trial variance, so the trial count is set by THEM: at 400 the worst
 * observed drift of a buzz mean over 20 replications was 0.078 against a 0.12
 * band — a margin thin enough to go red on an unlucky seed, and it did. 1500
 * brings the worst case under 0.04 while the suite still runs in a second.
 * Raise the trials before loosening the band; the band is the sensitivity.
 */
const TRIALS = 1500
/** Sampling noise at `TRIALS` is well inside this; a spent-share bug is not. */
const BAND = 0.12

const seat = (id: string, extra: Partial<Player> = {}): Player =>
  ({
    id,
    name: id,
    phase: 'group-challenge',
    moves: [],
    currentPosition: 0,
    ...extra,
  }) as unknown as Player

const buildGame = (challenge: object, difficulty: Game['difficulty']): Game =>
  ({
    id: 'bot-strength',
    host: 'human',
    tiles: [],
    regions: [],
    difficulty,
    includeMicroNations: false,
    started: true,
    players: { 'bot:x': seat('bot:x', { bot: true }) },
    rounds: [{ groupChallenge: { ...challenge }, groupAnswers: {}, playerTurns: {} }],
  }) as unknown as Game

/**
 * Compose and grade one round `TRIALS` times; returns the mean scored/maximum
 * over the trials that actually GRADED — dividing by `TRIALS` would let a
 * fixture that intermittently composes nothing drag the mean toward zero and
 * read as a strength regression.
 *
 * Each trial's clock was stamped where the brain really answers — somewhere in
 * `BOT_CLASSIC_WINDOW` of the budget left at the reveal — because the grader
 * prices a buzz off the server's clock at the moment it lands.
 *
 * `memoize` reuses a grade for an identical submission: the sketch scorer is
 * deterministic and slow, and the brain only ever draws one of two outlines.
 */
const realizedFraction = async (
  challenge: object,
  difficulty: Game['difficulty'],
  { memoize = false } = {}
) => {
  let total = 0
  let graded = 0
  const grades = new Map<string, { scored: number; maximum: number }>()
  for (let trial = 0; trial < TRIALS; trial++) {
    // A fresh game per trial: an empty `playerTurns` keeps every draw on the
    // difficulty dial rather than on the previous trial's mirror.
    const game = buildGame(challenge, difficulty)
    const round: Round = game.rounds[0]
    const seconds = classicPlaySeconds(round.groupChallenge) ?? 0
    const budget = seconds * 1000 + FIRST_TURN_GRACE_MS
    stampClassicClock(round, Date.now() - randomBetween(...BOT_CLASSIC_WINDOW) * budget)
    const submission = await composeClassicSubmission(game, round, 'bot:x')
    if (!submission) continue
    const key = memoize ? JSON.stringify(submission) : undefined
    const scoring =
      (key && grades.get(key)) ||
      (await gradeGroupAnswer({ game, round, playerId: 'bot:x', submission })).scoring
    if (key) grades.set(key, scoring)
    if (!scoring.maximum) continue
    total += scoring.scored / scoring.maximum
    graded++
  }
  // A fixture that never grades is a broken fixture, not a zero-strength bot.
  expect(graded).toBeGreaterThan(TRIALS / 2)
  return total / graded
}

/**
 * Both bounds, always: a one-sided floor cannot catch an OVERPAY, which is how
 * a bot claiming the whole pot slips through.
 *
 * `headroom` widens the ceiling for the kinds that pay a near miss — ghost
 * state tapers on distance from the place, trend race on how far down the
 * standings the pick sat — so a bot that misses its roll still banks something
 * and the realized mean sits legitimately above the dial. The floor stays
 * tight; it is the ceiling that has to make room for partial credit.
 */
const expectOnDial = (realized: number, difficulty: Game['difficulty'], headroom = 0) => {
  expect(realized).toBeGreaterThan(DIFFICULTY_SHARE[difficulty] - BAND)
  expect(realized).toBeLessThan(DIFFICULTY_SHARE[difficulty] + BAND + headroom)
}

/** What a near miss is worth on the proximity-tapered kinds. */
const PARTIAL_CREDIT_HEADROOM = 0.12

const BLITZ: NeighbourBlitzChallenge = {
  _type: 'neighbour-blitz-challenge',
  country: 'DE',
  neighbours: ['FR', 'PL', 'CZ', 'AT', 'CH', 'DK', 'NL', 'BE', 'LU'],
  durationSeconds: 45,
  maximumPoints: 12,
} as NeighbourBlitzChallenge

const BUZZ: SilhouetteChallenge = {
  _type: 'silhouette-challenge',
  country: 'SE',
  durationSeconds: 25,
  maximumPoints: 10,
} as SilhouetteChallenge

/** No correctness gate — the similarity IS the score, so a bot that traced the
 *  outline every time would bank the pot at every difficulty. */
const SKETCH = {
  _type: 'sketch-challenge',
  country: 'FR',
  durationSeconds: 40,
  maximumPoints: 10,
}

const HALVE = {
  _type: 'halve-challenge',
  region: 'asia',
  cuts: [['people'], ['money']],
  durationSeconds: 60,
  maximumPoints: 10,
}

/** A pin throw is priced by distance, not by a hit roll — the scatter radius
 *  IS the skill, and a radius drawn uniformly inward pays far over its dial. */
const PIN = {
  _type: 'pin-landmark-challenge',
  slug: Object.keys(PLACES).find(candidate => PLACES[candidate]?.coordinates),
  image: '/landmarks/placeholder.webp',
  perfectDistanceKm: 50,
  zeroDistanceKm: 2000,
  durationSeconds: 30,
  maximumPoints: 10,
}

const GHOST: GhostStateChallenge = {
  _type: 'ghost-state-challenge',
  territoryId: 'somaliland',
  parent: 'SO',
  durationSeconds: 25,
  maximumPoints: 10,
} as GhostStateChallenge

const TREND: TrendRaceChallenge = {
  _type: 'trend-race-challenge',
  metric: 'population',
  direction: 'risen',
  options: ['CN', 'IN', 'US', 'ID', 'PK', 'BR'],
  standings: ['IN', 'CN', 'US', 'ID', 'PK', 'BR'],
  windowStartYear: 2000,
  durationSeconds: 25,
  maximumPoints: 10,
} as TrendRaceChallenge

/** A dealt sheet from the real deck — the bot stamps what it knows and leaves
 *  the rest blank, so the net has to come out at the dial. */
const TWO_TRUTHS = (() => {
  const dealt = [
    ...CLAIMS.filter(claim => claim.truth).slice(0, 2),
    ...CLAIMS.filter(claim => !claim.truth).slice(0, 2),
  ]
  return {
    _type: 'two-truths-challenge',
    country: dealt[0].subject,
    cards: dealt.map(({ id, family, text, countries }) => ({ id, family, text, countries })),
    durationSeconds: 45,
    maximumPoints: 10,
  }
})()

const GROUND_PLAN: GroundPlanChallenge = {
  _type: 'ground-plan-challenge',
  country: 'US',
  city: 'Chicago',
  cut: { slug: 'chicago-loop', signature: true },
  crossings: 0,
  layers: [...GROUND_PLAN_LAYERS],
  secondsPerLayer: GROUND_PLAN_SECONDS_PER_LAYER,
  secondsPerHint: 5,
  durationSeconds: groundPlanSeconds(GROUND_PLAN_LAYERS.length),
  maximumPoints: 10,
}

const PYRAMID: PyramidSchemeChallenge = {
  _type: 'pyramid-scheme-challenge',
  country: 'JP',
  options: ['NE', 'JP', 'QA', 'IN'],
  band: 'easy',
  maximumGuesses: 2,
  durationSeconds: 40,
  maximumPoints: 10,
}

describe('bot strength realizes the difficulty dial', () => {
  // The buzz family: one target, an all-or-nothing pick, priced off the clock
  // at the moment the bot answers. The share must be spent ONCE — the odds of
  // landing cover what the moment costs, never a second roll on the pot.
  it.each(['easy', 'normal', 'hard'] as const)(
    'buzz rounds land near the %s share',
    async difficulty => expectOnDial(await realizedFraction(BUZZ, difficulty), difficulty)
  )

  // The first perfect sheet's bonus rides on top of the net, so a strong seat
  // may run a little over its dial.
  it.each(['easy', 'normal', 'hard'] as const)(
    'two-truths sheets land near the %s share',
    async difficulty =>
      expectOnDial(
        await realizedFraction(TWO_TRUTHS, difficulty),
        difficulty,
        PARTIAL_CREDIT_HEADROOM
      )
  )

  // Graded on the CITY, so a hit that names only the country banks nothing.
  it.each(['easy', 'normal', 'hard'] as const)(
    'ground-plan rounds land near the %s share',
    async difficulty => expectOnDial(await realizedFraction(GROUND_PLAN, difficulty), difficulty)
  )

  it.each(['easy', 'normal'] as const)(
    'ground-plan option boards land near the %s share',
    async difficulty =>
      expectOnDial(
        await realizedFraction(
          { ...GROUND_PLAN, options: ['Houston', 'Chicago'], maximumGuesses: 2 },
          difficulty
        ),
        difficulty
      )
  )

  // Fell through to the set-slice default, which hands a one-answer kind its
  // answer every time — every bot banked the whole pot.
  it.each(['easy', 'normal', 'hard'] as const)(
    'pyramid-scheme lands near the %s share',
    async difficulty => expectOnDial(await realizedFraction(PYRAMID, difficulty), difficulty)
  )

  it.each(['easy', 'normal', 'hard'] as const)(
    'collect-a-set rounds land near the %s share',
    async difficulty => expectOnDial(await realizedFraction(BLITZ, difficulty), difficulty)
  )

  // The grader scores the drawing itself, so the share has to ride how often
  // the bot traces the real outline.
  it.each(['easy', 'normal', 'hard'] as const)(
    'sketch scores its %s share, not the whole pot',
    async difficulty =>
      expectOnDial(await realizedFraction(SKETCH, difficulty, { memoize: true }), difficulty)
  )

  // The taper prices the throw, so the scatter radius has to BE the share —
  // a radius drawn uniformly inward paid ~0.73 on an easy seat's 0.35 dial.
  it.each(['easy', 'normal', 'hard'] as const)(
    'pin throws scatter to their %s share',
    async difficulty => expectOnDial(await realizedFraction(PIN, difficulty), difficulty)
  )

  it.each(['easy', 'normal', 'hard'] as const)(
    'halving lines miss by their %s share',
    async difficulty => expectOnDial(await realizedFraction(HALVE, difficulty), difficulty),
    20_000
  )

  // Both grade guess ZERO, so a decoy submitted first throws away a won round.
  // Neither is strictly all-or-nothing (a near miss pays partial), so the
  // UPPER bound matters as much as the lower.
  it.each(['easy', 'normal', 'hard'] as const)(
    'ghost-state grades the answer, not a decoy, at %s',
    async difficulty =>
      expectOnDial(await realizedFraction(GHOST, difficulty), difficulty, PARTIAL_CREDIT_HEADROOM)
  )

  it.each(['easy', 'normal', 'hard'] as const)(
    'trend-race grades the answer, not a decoy, at %s',
    async difficulty =>
      expectOnDial(await realizedFraction(TREND, difficulty), difficulty, PARTIAL_CREDIT_HEADROOM)
  )

  // The regression that scored a flat zero at every difficulty: a share-sized
  // PREFIX of `optimalPath` carries the start country and never bridges.
  it('completes a traversal route often enough to bank real points', async () => {
    const rules = {
      regions: [],
      difficulty: 'hard',
      includeMicroNations: false,
    } as unknown as Parameters<typeof pickTraversal>[0]
    const picked = pickTraversal(rules)
    expect(picked).toBeDefined()

    const challenge: TraversalChallenge = {
      _type: 'traversal-challenge',
      start: picked!.start,
      target: picked!.target,
      optimalHops: picked!.optimalHops,
      optimalPath: picked!.optimalPath,
      maximumClicks: 12,
      maximumPoints: 12,
    } as TraversalChallenge

    expectOnDial(await realizedFraction(challenge, 'hard'), 'hard')
  })

  // Easy deals 2-hop routes, whose interior is a SINGLE country. A miss branch
  // that floors its slice at one keeps that country, hands the grader the
  // whole route and banks near-full marks — the shape that made an easy seat
  // the strongest traversal player at the table.
  it('does not bridge on a miss when the route has one interior country', async () => {
    const rules = {
      regions: [],
      difficulty: 'easy',
      includeMicroNations: false,
    } as unknown as Parameters<typeof pickTraversal>[0]

    // Deal until a 2-hop route turns up; easy produces them about half the time.
    let picked = pickTraversal(rules)
    for (let attempt = 0; attempt < 40 && picked?.optimalPath.length !== 3; attempt++) {
      picked = pickTraversal(rules)
    }
    expect(picked?.optimalPath).toHaveLength(3)

    const challenge: TraversalChallenge = {
      _type: 'traversal-challenge',
      start: picked!.start,
      target: picked!.target,
      optimalHops: picked!.optimalHops,
      optimalPath: picked!.optimalPath,
      maximumClicks: 12,
      maximumPoints: 12,
    } as TraversalChallenge

    expectOnDial(await realizedFraction(challenge, 'easy'), 'easy')
  })
})
