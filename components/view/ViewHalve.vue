<template>
  <div v-if="challenge" class="halve challenge-shell">
    <Interstitial
      v-if="showInterstitial"
      tone="info"
      kind="halve"
      :title="`Halve ${halveRegionLabel(challenge.region)}`"
      :stakes="stakes"
      @done="begin({ onTimeout: bank })"
    />

    <ChallengePrompt :compact="isShort">
      <h1 class="map-caption">{{ headline }}</h1>
      <span v-if="!outcomeShown" class="map-caption sub">{{ subline }}</span>
      <GuessTicker :entries="entries" :players="gameStore.game?.players ?? {}" />
    </ChallengePrompt>

    <HalveReveal
      v-if="outcomeShown"
      class="stage"
      :challenge="challenge"
      :difficulty="difficulty"
      :lines="banked"
    />
    <HalveStage
      v-else
      v-model="current"
      class="stage"
      :scene="scene"
      :label="headline"
      :interactive="!submitted && !showInterstitial"
      :ghost="lines[cut - 1]"
      :named="!isHardMode(gameStore.game)"
    />

    <footer>
      <div v-if="!outcomeShown" class="lock-row">
        <ButtonFilled :disabled="!current || submitted" @click="lockIn">
          {{ lockLabel }}
        </ButtonFilled>
        <ChallengeTimerRadial class="lock-clock" :value="secondsLeft" :total="duration" />
      </div>
      <RoundContinue v-else :subject="subject" />
    </footer>
  </div>
</template>
<script lang="ts" setup>
import ButtonFilled from '~/components/button/ButtonFilled.vue'
import ChallengePrompt from '~/components/challenge/ChallengePrompt.vue'
import ChallengeTimerRadial from '~/components/challenge/ChallengeTimerRadial.vue'
import HalveReveal from '~/components/challenge/HalveReveal.vue'
import HalveStage from '~/components/challenge/HalveStage.vue'
import RoundContinue from '~/components/challenge/RoundContinue.vue'
import GuessTicker from '~/components/feedback/GuessTicker.vue'
import Interstitial from '~/components/feedback/Interstitial.vue'
import { isHardMode } from '~~/lib/game-rules'
import { halveNouns, halveRegionLabel, halveSkipsRussia } from '~~/lib/halve'
import { useHalveScene } from '~~/lib/use-halve-scene'
import { useIsShortViewport } from '~~/lib/use-viewport'
import { useGroupChallenge } from '~~/lib/useGroupChallenge'
import type { HalveLine } from '~~/types/halve.types'

const {
  gameStore,
  challenge,
  currentRound,
  showInterstitial,
  submitted,
  secondsLeft,
  duration,
  subject,
  begin,
  submitOnce,
  stopCountdown,
  announce,
  entries,
  boothAnswer,
  outcomeShown,
} = useGroupChallenge('halve-challenge')

const isShort = useIsShortViewport()
const difficulty = computed(() => gameStore.game?.difficulty ?? 'normal')
const scene = useHalveScene(() => challenge.value?.region)

const lines = ref<HalveLine[]>([])
const current = ref<HalveLine>()
const cut = computed(() => lines.value.length)
const cuts = computed(() => challenge.value?.cuts ?? [])
const asked = computed(() => cuts.value[Math.min(cut.value, cuts.value.length - 1)] ?? [])

const headline = computed(() => {
  const active = challenge.value
  if (!active) return ''
  if (outcomeShown.value) return `How ${halveRegionLabel(active.region)} really splits`
  return asked.value.length > 1
    ? `One line to halve ${halveNouns(asked.value)}`
    : `Halve ${halveNouns(asked.value)}`
})

const subline = computed(() => {
  if (current.value) return 'Drag an end to adjust, or draw again'
  if (cut.value) return 'Same map, new line. Your last one is still there'
  return challenge.value && halveSkipsRussia(challenge.value.region)
    ? 'Drag a line across the map. Only green countries count, so Russia sits out'
    : 'Drag a line across the map'
})

const stakes = computed(() =>
  cuts.value.length > 1
    ? `Two straight lines: first halve ${halveNouns(cuts.value[0] ?? [])}, then ${halveNouns(cuts.value[1] ?? [])}. The closer to an even split, the more you earn.`
    : `One straight line must halve ${halveNouns(cuts.value[0] ?? [])} at the same time. It can always be done.`
)

const lockLabel = computed(() =>
  !current.value ? 'Draw a line' : cut.value < cuts.value.length - 1 ? 'Next line' : 'Lock it in'
)

const banked = computed<HalveLine[]>(() =>
  gameStore.watching
    ? (boothAnswer.value?.lines ?? [])
    : lines.value.length
      ? lines.value
      : (currentRound.value?.round.groupAnswers[gameStore.seatId]?.lines ?? [])
)

const keepLine = () => {
  if (!current.value) return
  lines.value.push(current.value)
  current.value = undefined
}

const lockIn = () => {
  if (submitted.value || !current.value) return
  keepLine()
  if (cut.value >= cuts.value.length) bank()
}

/** Time-up banks whatever stands, the unlocked line included. */
const bank = () => {
  if (submitted.value) return
  keepLine()
  stopCountdown()
  announce({ kind: 'presence' })
  submitOnce([], { lines: lines.value })
}
</script>
<style lang="scss" scoped>
.halve {
  pointer-events: auto;
}

.stage {
  width: 100%;
  margin: 0 auto;
  max-width: 150rem;
  padding: 0.8rem 1.6rem 0;
  flex: 1 1 0;
}

footer {
  display: flex;
  justify-content: center;
}
</style>
