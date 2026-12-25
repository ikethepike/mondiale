<template>
  <div ref="root" class="intro-overlay gauntlet-card final-question-card" @click="skip">
    <div class="content">
      <span data-intro class="kicker">{{ kicker }}</span>
      <h1 data-intro>{{ briefing.name }}</h1>
      <hr data-intro />
      <p data-intro class="stakes">{{ briefing.rule }}</p>
      <small data-intro class="skip-hint">Tap to start</small>
    </div>
  </div>
</template>
<script lang="ts" setup>
import { finalChallengeBriefing } from '~~/lib/challenges/final-challenge'
import { clamp } from '~~/lib/number'
import {
  FINAL_CARD_HOLD_MS,
  FINAL_CARD_TOTAL_MS,
  MOVE_INTERSTITIAL_OVERHEAD_MS,
} from '~~/lib/round-beats'
import { useIntroBeat } from '~~/lib/use-intro-beat'
import { readServerNow } from '~~/lib/use-server-now'
import type { FinalChallengeItem } from '~~/types/challenges/final-challenge.type'

/** The title card between gauntlet questions: the mode, its rule, the pass mark. */
const props = defineProps<{
  challenge: FinalChallengeItem
  kicker: string
  /** When the server starts the clock without a tap — a remount holds only until then. */
  endsAt: number
}>()

const emit = defineEmits<{ done: [] }>()

const briefing = finalChallengeBriefing(props.challenge)
const remainingMs = () => props.endsAt - readServerNow()

const root = ref<HTMLElement>()
const { skip } = useIntroBeat(
  root,
  {
    pieceSelector: '[data-intro]',
    holdFor: () =>
      clamp(remainingMs() - MOVE_INTERSTITIAL_OVERHEAD_MS, 0, FINAL_CARD_HOLD_MS) / 1000,
    reducedMotionHoldMs: clamp(remainingMs(), 0, FINAL_CARD_TOTAL_MS),
  },
  () => emit('done')
)
</script>
