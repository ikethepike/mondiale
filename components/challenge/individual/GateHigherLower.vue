<template>
  <template v-if="currentDuel">
    <h1 class="map-caption">Which ranks higher — {{ topic }}?</h1>
    <span class="map-caption sub">Duel {{ index + 1 }} of {{ total }} — win them all</span>
    <GateOptionsDock>
      <div class="duel" :style="{ '--race': `${DUEL_RACE_MS}ms` }">
        <div class="gate-options card-options two-up">
          <button
            v-for="option in [currentDuel.a, currentDuel.b]"
            :key="`${index}-${option}`"
            class="card-option duel-option"
            :class="cardClass(option)"
            type="button"
            :disabled="running"
            @click="answerDuel(option)"
          >
            <CountryTileFlag class="option-flag" :country="getCountry(option)" />
            <span>{{ countryName(option) }}</span>
          </button>
        </div>
        <DuelRace
          v-if="challenge.higherLower"
          :key="index"
          :countries="[currentDuel.a, currentDuel.b]"
          :accessor-id="challenge.higherLower.accessorId"
          :color="PAIR_COLORS[index % PAIR_COLORS.length]"
          :running="running"
        />
      </div>
    </GateOptionsDock>
  </template>
</template>
<script lang="ts" setup>
import DuelRace from '~/components/challenge/DuelRace.vue'
import GateOptionsDock from '~/components/challenge/individual/GateOptionsDock.vue'
import CountryTileFlag from '~/components/country/CountryTileFlag.vue'
import { accessorTopicLabel } from '~~/lib/challenges'
import { countryName, getCountry } from '~~/lib/country'
import { useClientEvents } from '~~/lib/events/client-side'
import { DUEL_RACE_MS, HIGHER_LOWER_REVEAL_MS } from '~~/lib/gate-timing'
import { useGateChallenge } from '~~/lib/use-gate-challenge'
import { higherLowerWon } from '~~/lib/gate-steps'
import { PAIR_COLORS } from './pair-colors'
import type { IndividualChallenge } from '~~/types/challenges/individual-challenge.type'
import type { ISOCountryCode } from '~~/types/geography.types'

const props = defineProps<{ challenge: IndividualChallenge }>()

const { gameStore } = useClientEvents()
const { status, gateSteps, submitAnswer } = useGateChallenge()

const racing = ref(false)
let raceTimer: ReturnType<typeof setTimeout> | undefined
// The map's wash would call the deciding race before it is run.
onMounted(() => {
  gameStore.map.washHeld = true
})
onBeforeUnmount(() => {
  clearTimeout(raceTimer)
  gameStore.map.washHeld = false
})

/** The verdict's steps drive it too, so the booth and a reload see the deciding race. */
const running = computed(() => (racing.value || !!status.value) && gateSteps.value.length > 0)
const index = computed(() => gateSteps.value.length - (running.value ? 1 : 0))
const total = computed(() => props.challenge.higherLower?.pairs.length ?? 0)
const currentDuel = computed(() => props.challenge.higherLower?.pairs[index.value])
const topic = computed(() => {
  const accessorId = props.challenge.higherLower?.accessorId
  return accessorId ? accessorTopicLabel(accessorId) : ''
})

const cardClass = (option: ISOCountryCode) => {
  const accessorId = props.challenge.higherLower?.accessorId
  const duel = currentDuel.value
  if (!running.value || !accessorId || !duel || option !== gateSteps.value[index.value]) return
  return higherLowerWon(accessorId, duel, option) ? 'was-right' : 'was-wrong'
}

// Paint the faced pairs onto the map in matching colours (win or loss).
const revealDuelsOnMap = () => {
  const faced = props.challenge.higherLower?.pairs.slice(0, gateSteps.value.length) ?? []
  gameStore.map.countryGroupings = faced.map(({ a, b }, position) => ({
    color: PAIR_COLORS[position % PAIR_COLORS.length],
    countries: [a, b],
  }))
  gameStore.map.focus = faced.flatMap(({ a, b }) => [a, b])
}

const answerDuel = (picked: ISOCountryCode) => {
  const higherLower = props.challenge.higherLower
  const duel = currentDuel.value
  if (!higherLower || !duel || status.value || running.value) return

  const other = picked === duel.a ? duel.b : duel.a
  const won = higherLowerWon(higherLower.accessorId, duel, picked)

  const decisive = !won || index.value >= total.value - 1
  gateSteps.value.push(picked)
  racing.value = true
  const steps = [...gateSteps.value]
  if (!decisive) {
    raceTimer = setTimeout(() => {
      racing.value = false
    }, HIGHER_LOWER_REVEAL_MS)
    return
  }

  revealDuelsOnMap()
  // Any lost duel fails the challenge: submit a token that can't match
  const wrongToken = props.challenge.country === picked ? other : picked
  submitAnswer(won ? props.challenge.country : wrongToken, steps)
}
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/breakpoints' as *;

.duel {
  gap: 1rem;
  max-width: 100%;
  width: fit-content;
  display: flex;
  flex-flow: column nowrap;

  @media (max-width: $tablet) {
    width: 100%;
  }
}

// The verdict waits for the race to finish.
.duel-option {
  &.was-right,
  &.was-wrong {
    transition:
      background var(--motion-base) var(--race),
      border-color var(--motion-base) var(--race);
  }

  &:disabled {
    opacity: 1;
  }
}
</style>
