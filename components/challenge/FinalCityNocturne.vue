<template>
  <div class="final-city-nocturne">
    <!-- Lit cities: warm dots pinned in screen space from projected coords.
         At the reveal, the missed ones surface cold and dim — the map itself
         shows what stayed dark. -->
    <NightLights :lights="lights" />
    <footer ref="consoleFooter" class="shell-footer">
      <NightConsole
        v-show="!finished"
        :lit="named.size"
        :quota="challenge.quota"
        :seconds-left="secondsLeft"
        :duration-seconds="challenge.durationSeconds"
        :feedback="feedback"
      >
        <input
          ref="field"
          v-model="entry"
          type="text"
          aria-label="Your guess"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="go"
          :disabled="paused || finished"
          @input="tryEntry"
          @keydown.enter.prevent="onEnter"
        />
        <!-- The prompt as an inert twin, never the placeholder attribute —
             its words ("cities…") put Safari's AutoFill Contact over the
             console (see templates/_ghost-placeholder.scss) -->
        <span v-if="!entry" class="ghost-placeholder" aria-hidden="true"
          >Type {{ countryLabel }}'s big cities…</span
        >
      </NightConsole>
    </footer>
  </div>
</template>
<script lang="ts" setup>
import NightConsole from '~/components/challenge/NightConsole.vue'
import NightLights, { type NightLight } from '~/components/challenge/NightLights.vue'
import { COUNTRIES } from '~~/data/countries.gen'
import { countryName, normalizeCountryName } from '~~/lib/country'
import { useClientEvents } from '~~/lib/events/client-side'
import { useFinalStageClock } from '~~/lib/use-final-stage-clock'
import { useFooterBerth } from '~~/lib/use-footer-berth'
import { useNocturne } from '~~/lib/use-nocturne'
import { useFlash } from '~~/lib/use-flash'
import { useFinalLight } from '~~/lib/use-seat-record'
import { nocturneCities } from '~~/lib/challenges/final-challenge'
import { useIsCoarsePointer } from '~~/lib/use-viewport'

import type { CityNocturneChallenge } from '~~/types/challenges/final-challenge.type'

/**
 * City Nocturne: the world goes dark, one country's own border glows, and
 * every correctly typed city ignites warm and yellow at its true spot.
 *
 * The night is real map styling — `useNocturne`'s body class restyles every
 * country path's fill and stroke, so it pans and zooms with zero lag. Only the
 * city dots track the camera (NightLights), and they fade out during
 * gestures. No suggestions — the suggestion list would BE the answer sheet.
 * Each lit name travels as it lands (`final-light`); the server counts that
 * record, so only the canonical names it kept in time are graded.
 */
const props = defineProps<{
  challenge: CityNocturneChallenge
  paused: boolean
  revealed: boolean
}>()

const emit = defineEmits<{ finished: [namedCities: string[]] }>()

const { gameStore, seatCursor } = useClientEvents()
const { light, refused } = useFinalLight()

const field = ref<HTMLInputElement>()
const entry = ref('')
const named = ref(new Set<string>(seatCursor.value?.lit))
const finished = ref(false)

// The framed country stays visible above the console (and the keyboard)
const consoleFooter = ref<HTMLElement>()
useFooterBerth(consoleFooter)
const isCoarsePointer = useIsCoarsePointer()

// The night — body skin, chrome tint and the framed country's glow — plus the
// daybreak this component can no longer forget on unmount.
// Held: the round frames ONE country and every answer sits inside it, so the
// camera the round settled on IS the question. Nothing to go looking for.
const { nightfall } = useNocturne(() => [props.challenge.country], { held: true })

const countryLabel = computed(() => countryName(COUNTRIES[props.challenge.country]))
const cities = nocturneCities(props.challenge)
watch(refused, names => {
  for (const name of names) named.value.delete(name)
})

const { secondsLeft, running, expired, stop } = useFinalStageClock(props.challenge.durationSeconds)

const lights = computed<NightLight[]>(() => {
  // Dot area tracks population (sqrt for area-proportionality), so the
  // capital reads bigger than the fifth city without swallowing the map
  const largest = Math.max(...cities.map(city => city.population))
  return cities
    .filter(city => named.value.has(city.name) || finished.value)
    .map(city => {
      // The map speaks the local tongue: type "Moscow", light "Москва" —
      // canonical beneath, and only when it's a different word
      const label = city.native ?? city.local ?? city.name
      return {
        key: city.name,
        lat: city.lat,
        lng: city.lng,
        state: named.value.has(city.name) ? 'lit' : 'missed',
        label,
        sublabel: label.toLowerCase() === city.name.toLowerCase() ? undefined : city.name,
        size: 0.7 + Math.sqrt(city.population / largest) * 0.9,
      }
    })
})

const settle = () => {
  if (finished.value) return false
  finished.value = true
  stop()
  return true
}
const finish = () => {
  if (!settle()) return
  emit('finished', [...named.value])
}
watch(expired, ran => {
  if (ran) finish()
})

let begun = false
const start = () => {
  if (begun || finished.value) return
  begun = true
  gameStore.map.focus = [props.challenge.country]
  nightfall()
}
// Round-start autofocus is desktop-only, same policy as the input homes
watch(running, live => {
  if (live && !isCoarsePointer.value) field.value?.focus()
})

const cityFor = (typed: string) =>
  cities.find(city =>
    [city.name, ...city.alt].some(variant => normalizeCountryName(variant) === typed)
  )

const { feedback, flash } = useFlash()

const onEnter = () => {
  const typed = entry.value.trim()
  if (!typed || tryEntry()) return
  const lit = cityFor(normalizeCountryName(typed))
  flash(
    lit
      ? `${lit.name} is already lit.`
      : `“${typed}” isn't one of the ${props.challenge.cityCount} biggest.`
  )
  entry.value = ''
}

const tryEntry = (): boolean => {
  const hit = cityFor(normalizeCountryName(entry.value))
  if (!hit || named.value.has(hit.name)) return false

  named.value.add(hit.name)
  light(hit.name)
  entry.value = ''
  return true
}

watch(
  () => props.paused,
  paused => {
    if (!paused) start()
  },
  { immediate: true }
)
watch(
  () => seatCursor.value?.lit,
  lit => {
    for (const name of lit ?? []) named.value.add(name)
  }
)
// A reload can land between the last light and its submit: the restored record finishes it.
watch(
  () => running.value && !props.revealed && named.value.size >= props.challenge.quota,
  passed => {
    if (passed) finish()
  },
  { immediate: true }
)
watch(
  () => props.revealed,
  revealed => {
    if (revealed) settle()
  },
  { immediate: true }
)
</script>
<!-- The night skin is templates/_nocturne-night.scss and the dots are
     NightLights — both shared with the Star Chart. -->
<style lang="scss" scoped>
// Scenic overlay per the challenge-shell contract: the lights stay
// pointer-inert behind everything; the console stands in a .shell-footer at
// the column's foot and inherits the shared berth + bottom clearance.
.final-city-nocturne {
  inset: 0;
  display: flex;
  position: absolute;
  pointer-events: none;
  flex-flow: column nowrap;
  justify-content: flex-end;
}
</style>
