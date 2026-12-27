import { describe, expect, it } from 'vitest'
import {
  FINAL_STAGE_LEAD_MS,
  finalClockDeadline,
  finalOpeningEndsAt,
  finalQuestionDeadline,
  finalQuestionNumber,
  finalStageRanOut,
  finalVerdictLeadMs,
  PODIUM_REVEAL_MS,
} from '~~/lib/final-timing'
import {
  FINAL_CARD_TOTAL_MS,
  FINAL_QUESTION_CAP_MS,
  GATECRASHERS_CAP_MS,
  INTERSTITIAL_TOTAL_MS,
  FINAL_REVEAL_HOLD_MS,
} from '~~/lib/round-beats'
import type { FinalChallengeItem } from '~~/types/challenges/final-challenge.type'

const AT = 1_000_000
const NOCTURNE = {
  _type: 'city-nocturne-challenge',
  durationSeconds: 40,
} as unknown as FinalChallengeItem
const GATECRASHERS = { _type: 'gatecrashers-challenge' } as unknown as FinalChallengeItem
const REGION = { _type: 'region-challenge' } as unknown as FinalChallengeItem

describe('the gauntlet stage clock', () => {
  it('the first question waits out both cards, a later one its title card; a release counts from the tap', () => {
    expect(finalQuestionDeadline(NOCTURNE, 'normal', AT, true)).toBe(
      AT + INTERSTITIAL_TOTAL_MS + FINAL_CARD_TOTAL_MS + FINAL_STAGE_LEAD_MS + 40_000
    )
    expect(finalQuestionDeadline(NOCTURNE, 'normal', AT, false)).toBe(
      AT + FINAL_CARD_TOTAL_MS + FINAL_STAGE_LEAD_MS + 40_000
    )
    expect(finalClockDeadline(NOCTURNE, 'normal', AT)).toBe(AT + FINAL_STAGE_LEAD_MS + 40_000)
    expect(finalClockDeadline(REGION, 'normal', AT)).toBe(
      AT + FINAL_STAGE_LEAD_MS + FINAL_QUESTION_CAP_MS
    )
    expect(finalClockDeadline(GATECRASHERS, 'normal', AT)).toBe(
      AT + FINAL_STAGE_LEAD_MS + GATECRASHERS_CAP_MS
    )
  })

  it('tells a stage that ran out on its own from one the player answered', () => {
    const deadline = AT + 40_000
    expect(finalStageRanOut(NOCTURNE, 'normal', { deadline }, AT)).toBe(true)
    expect(finalStageRanOut(NOCTURNE, 'normal', { deadline, lit: ['Oslo'] }, AT)).toBe(false)
    expect(finalStageRanOut(NOCTURNE, 'normal', { deadline, lit: ['Oslo'] }, deadline)).toBe(true)
    expect(finalStageRanOut(REGION, 'normal', { deadline }, deadline)).toBe(false)
  })

  it('the opening is spent where its clock was released, on every question', () => {
    for (const item of [NOCTURNE, REGION]) {
      const landed = { enteredAt: AT, deadline: finalQuestionDeadline(item, 'normal', AT, true) }
      expect(finalOpeningEndsAt(item, 'normal', landed, true)).toBe(
        AT + INTERSTITIAL_TOTAL_MS + FINAL_CARD_TOTAL_MS
      )
      const tapped = { enteredAt: AT, deadline: finalClockDeadline(item, 'normal', AT + 700) }
      expect(finalOpeningEndsAt(item, 'normal', tapped, false)).toBe(AT + 700)
    }
    expect(finalOpeningEndsAt(REGION, 'normal', { enteredAt: AT }, false)).toBe(
      AT + FINAL_CARD_TOTAL_MS
    )
  })
})

describe('finalQuestionNumber', () => {
  it('counts the question on screen, not the questions left', () => {
    expect(finalQuestionNumber({ turn: undefined, totalCount: 10 })).toBe(1)
    expect(finalQuestionNumber({ turn: 4, totalCount: 10 })).toBe(5)
  })

  it('a missed last question keeps its place through the hold and its replacement', () => {
    // The verdict's save pushes the replacement; the turn only moves on after the hold.
    expect(finalQuestionNumber({ turn: 9, totalCount: 10 })).toBe(10)
    expect(finalQuestionNumber({ turn: 10, totalCount: 10 })).toBe(10)
    expect(finalQuestionNumber({ turn: 13, totalCount: 10 })).toBe(10)
  })
})

describe('finalVerdictLeadMs', () => {
  const onMap: FinalChallengeItem = {
    _type: 'max-challenge',
    accessorId: 'people.population',
    country: 'IN',
  }
  const onPodium: FinalChallengeItem = { ...onMap, lineup: ['IN', 'CN', 'US', 'ID', 'PK', 'NG'] }

  it('holds the result only for an answered podium, inside the shortest hold', () => {
    expect(finalVerdictLeadMs(onPodium, true)).toBe(PODIUM_REVEAL_MS)
    expect(finalVerdictLeadMs(onPodium, false)).toBe(0)
    expect(finalVerdictLeadMs(onMap, true)).toBe(0)
    expect(finalVerdictLeadMs(undefined, true)).toBe(0)
    expect(PODIUM_REVEAL_MS).toBeLessThan(FINAL_REVEAL_HOLD_MS)
  })
})
