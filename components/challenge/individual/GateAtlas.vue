<template>
  <template v-if="challenge.atlas">
    <h1 class="map-caption">Atlas</h1>
    <span class="map-caption sub">
      Bank {{ challenge.atlas.target }} links — each name begins where the last one ended, or shares
      its ending{{ challenge.atlas.overlaps ? ' (a shared ending pays its length)' : '' }}
    </span>

    <AtlasChainRail
      :chain="atlasChain"
      :spellings="atlasSpellings"
      :pays-overlaps="challenge.atlas.overlaps"
      :next-openers="openers"
      live
    />

    <span class="map-caption tally">{{ banked }} / {{ challenge.atlas.target }}</span>

    <Transition name="hint">
      <span v-if="note" class="map-caption hint">{{ note }}</span>
    </Transition>
    <span class="visually-hidden" aria-live="polite">{{ note }}</span>

    <div class="hint-row">
      <Transition name="caption">
        <button
          v-if="hintUnlocked && !hintName && !hintSpent"
          class="hint-button"
          type="button"
          @click="buyHint"
        >
          <StatTopicIcon class="hint-icon" topic="question" />
          Name one that works (−{{ GATE_HINT_BITE_STEPS }} from the pot)
        </button>
        <span v-else-if="hintName" class="map-caption hint-offer">Try {{ hintName }}</span>
      </Transition>
    </div>

    <Teleport v-if="footerReady" to="#gate-footer">
      <div class="guess-box">
        <ChallengeConsole :value="secondsLeft" :total="ATLAS_SECONDS">
          <!-- Pure recall — except on easy, where the dropdown returns from the
               third typed character: you still recall how a name STARTS, the
               list only saves the typing. -->
          <CountryGuessInput
            ref="guessInput"
            :suggest="isEasy"
            :suggest-from="ATLAS_EASY_SUGGEST_FROM"
            :excluded="atlasChain"
            :placeholder="`${openersLabel}, or an ending…`"
            @guess="onGuess"
            @miss="bounce('No country by that name')"
          />
        </ChallengeConsole>
      </div>
    </Teleport>
  </template>
</template>
<script lang="ts" setup>
import ChallengeConsole from '~/components/challenge/ChallengeConsole.vue'
import AtlasChainRail from '~/components/challenge/AtlasChainRail.vue'
import StatTopicIcon from '~/components/challenge/StatTopicIcon.vue'
import CountryGuessInput from '~/components/country/CountryGuessInput.vue'
import {
  ATLAS_EASY_SUGGEST_FROM,
  atlasChainCredit,
  atlasFollowSpelling,
  atlasNeedsLabel,
  atlasOpeners,
  atlasOpenersLabel,
  atlasPlayedName,
  atlasStep,
  pickAtlasHint,
} from '~~/lib/atlas-chain'
import { countryName } from '~~/lib/country'
import { writeMapList } from '~~/lib/map-paint'
import { useClientEvents } from '~~/lib/events/client-side'
import { playableWorldCountries } from '~~/lib/game-rules'
import { DWELL } from '~~/lib/motion'
import { GATE_HINT_BITE_STEPS, HINT_UNLOCK_FIRST_ELAPSED } from '~~/lib/scoring'
import { useGateChallenge, useGateClock } from '~~/lib/use-gate-challenge'
import { ATLAS_SECONDS } from '~~/lib/gate-timing'
import type { IndividualChallenge } from '~~/types/challenges/individual-challenge.type'
import type { Country } from '~~/types/geography.types'

const props = defineProps<{ challenge: IndividualChallenge }>()

const { status, missNote, atlasChain, atlasSpellings, isEasy, submitAnswer, recordHint, giveUp } =
  useGateChallenge()
const { gameStore } = useClientEvents()

const credit = computed(() => ({ payOverlaps: !!props.challenge.atlas?.overlaps }))
const pool = computed(() =>
  playableWorldCountries(gameStore.game ?? { regions: [], difficulty: 'normal' })
)

const head = computed(() => atlasChain.value.at(-1) ?? props.challenge.atlas?.seed)
const openers = computed(() => (head.value ? atlasOpeners(head.value, atlasSpellings.value) : []))
const openersLabel = computed(() =>
  head.value ? atlasOpenersLabel(head.value, atlasSpellings.value) : ''
)
const needs = computed(() => (head.value ? atlasNeedsLabel(head.value, atlasSpellings.value) : ''))
const headName = computed(() =>
  head.value ? atlasPlayedName(head.value, atlasSpellings.value) : ''
)
const banked = computed(() =>
  atlasChainCredit(atlasChain.value, credit.value, atlasSpellings.value)
)

const footerReady = ref(false)
const guessInput = ref<InstanceType<typeof CountryGuessInput>>()

// The transient layer: one note at a time, self-clearing — the rail is the
// durable record, this is commentary.
const note = ref<string>()
let noteTimer: ReturnType<typeof setTimeout> | undefined
const bounce = (message: string) => {
  note.value = message
  if (noteTimer) clearTimeout(noteTimer)
  noteTimer = setTimeout(() => (note.value = undefined), DWELL.hint)
}
onBeforeUnmount(() => noteTimer && clearTimeout(noteTimer))

const { secondsLeft, elapsedFraction, stop } = useGateClock({
  onExpire: () => {
    missNote.value = `Time ran out at ${headName.value}`
    gameStore.map.pulsing = []
    giveUp()
  },
})
const hintUnlocked = computed(() => elapsedFraction.value >= HINT_UNLOCK_FIRST_ELAPSED)

/** The bought continuation's name — cleared when its letter is answered, but
 *  the purchase stays spent (one hint, one bite). */
const hintName = ref<string>()
const hintSpent = ref(false)
const buyHint = () => {
  if (hintSpent.value || status.value || !head.value) return
  const pick = pickAtlasHint(
    head.value,
    atlasChain.value,
    pool.value,
    credit.value,
    atlasSpellings.value
  )
  if (!pick) return bounce('No help left on this letter')
  hintSpent.value = true
  hintName.value = countryName(pick)
  recordHint('continuation')
}

onMounted(() => {
  if (props.challenge.atlas && !atlasChain.value.length) {
    atlasChain.value = [props.challenge.atlas.seed]
  }
  footerReady.value = true
})

// The chain paints itself: green fills, dotted hops junction to junction,
// the camera on the head and the name before it, and the ember pulse on the
// head. The shell's clearBoard resets all of it for the next gate; the paint
// survives the result beat on purpose — it is the reveal's backdrop.
watch(
  atlasChain,
  chain => {
    if (!chain.length) return
    gameStore.map.highlighted = new Set(chain)
    gameStore.map.tints = Object.fromEntries(chain.map(isoCode => [isoCode, 'optimal' as const]))
    writeMapList(
      gameStore.map,
      'hopLinks',
      chain.slice(1).map((isoCode, index) => `${chain[index]}>${isoCode}`)
    )
    writeMapList(gameStore.map, 'focus', chain.slice(-2))
    writeMapList(gameStore.map, 'pulsing', status.value ? [] : [chain[chain.length - 1]])
  },
  { immediate: true }
)

const onGuess = (country: Country, typed: string) => {
  if (status.value || !props.challenge.atlas) return
  const chain = atlasChain.value
  const anchor = head.value
  if (!anchor) return

  if (chain.includes(country.isoCode)) {
    return bounce(`${countryName(country)} is already in the chain`)
  }
  const follows = atlasFollowSpelling(anchor, country.isoCode, atlasSpellings.value, typed)
  if (!follows) {
    return bounce(
      `${typed.trim() || countryName(country)} doesn't chain from ${headName.value} — try ${needs.value}`
    )
  }

  if (follows.spelling) {
    atlasSpellings.value = { ...atlasSpellings.value, [country.isoCode]: follows.spelling }
  }
  atlasChain.value = [...chain, country.isoCode]
  hintName.value = undefined
  note.value = undefined

  if (banked.value >= props.challenge.atlas.target) {
    stop()
    gameStore.map.pulsing = []
    const steps = atlasChain.value.slice(1).map(isoCode => atlasStep(isoCode, atlasSpellings.value))
    return submitAnswer(props.challenge.country, steps)
  }
  // Mid-round refocus — the keyboard is already up, keep the rally going.
  guessInput.value?.focus()
}
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;

// Shared recipes carry the layout (map-caption, hint-row, guess-box,
// country-chip-list); only the gate's own accents live here.
.tally {
  font-size: 1.4rem;
  font-weight: 700;
  padding: 0.2rem 0.9rem;
}

.hint-offer {
  padding: 0.3rem 1rem;
  color: var(--soft-blue);
}
</style>
