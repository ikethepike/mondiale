<template>
  <section ref="panel" class="birth-order">
    <p class="status" aria-live="polite">{{ slipLine }}</p>
    <ol class="line" aria-label="Placed so far, oldest first">
      <li v-for="(country, index) in line" :key="index" class="place" :class="{ filled: country }">
        <template v-if="country">
          <CountryFlag class="flag" :country="country" mode="background" />
          <span class="name">{{ countryName(country) }}</span>
          <strong>{{ birthYear(country.isoCode) }}</strong>
        </template>
        <span v-else class="ordinal">{{ formatOrdinal(index + 1) }}</span>
      </li>
    </ol>
    <ul class="country-chip-list">
      <li v-for="country in waiting" :key="country.isoCode">
        <CountryChip
          tag="button"
          type="button"
          class="map-caption"
          compact
          :class="{ stray: country.isoCode === justSlipped }"
          :country="country"
          :disabled="disabled"
          @click="$emit('pick', country.isoCode)"
        />
      </li>
    </ul>
  </section>
</template>
<script lang="ts" setup>
import CountryChip from '~/components/country/CountryChip.vue'
import CountryFlag from '~/components/country/CountryFlag.vue'
import { birthYear, replayBirthOrder } from '~~/lib/birth-order'
import { countryName, getCountry } from '~~/lib/country'
import { formatOrdinal } from '~~/lib/number'
import { useFooterBerth } from '~~/lib/use-footer-berth'
import type { BirthOrderChallenge } from '~~/types/challenges/final-challenge.type'
import type { ISOCountryCode } from '~~/types/geography.types'

/** Birth Order's console: the line so far, and the countries still to place. */
const props = defineProps<{
  challenge: BirthOrderChallenge
  picks: readonly ISOCountryCode[]
  disabled: boolean
}>()

defineEmits<{ pick: [isoCode: ISOCountryCode] }>()

const panel = ref<HTMLElement>()
useFooterBerth(panel)

const run = computed(() => replayBirthOrder(props.challenge, props.picks))
const line = computed(() =>
  props.challenge.countries.map((_, index) => {
    const isoCode = run.value.placed[index]
    return isoCode && getCountry(isoCode)
  })
)
const waiting = computed(() =>
  props.challenge.countries
    .filter(isoCode => !run.value.placed.includes(isoCode))
    .map(isoCode => getCountry(isoCode))
)
const justSlipped = computed(() => {
  const last = props.picks.at(-1)
  return last && !run.value.placed.includes(last) ? last : undefined
})
const slipLine = computed(() => {
  if (justSlipped.value) {
    return `Another is older than ${countryName(getCountry(justSlipped.value))}. No slips left.`
  }
  if (!props.challenge.slips) return 'One slip ends it.'
  return run.value.slips.length ? 'No slips left.' : 'You can slip once.'
})
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;
@use '~/assets/scss/rules/breakpoints' as *;

.birth-order {
  gap: 1.2rem;
  left: 50%;
  bottom: calc(var(--bottom-clearance) + 1.6rem);
  display: flex;
  padding: 1.4rem 1.6rem;
  position: absolute;
  transform: translateX(-50%);
  pointer-events: auto;
  align-items: center;
  flex-flow: column nowrap;
  border-radius: $cardRadius;
  background: milk(0.92);
  backdrop-filter: blur(0.6rem);
  width: min(64rem, calc(100% - 2.4rem));
}

.line {
  gap: 0.8rem;
  margin: 0;
  width: 100%;
  padding: 0;
  display: grid;
  list-style: none;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
}

.place {
  gap: 0.3rem;
  display: flex;
  padding: 0.6rem 0.3rem;
  min-height: 7.2rem;
  align-items: center;
  font-size: 1.2rem;
  border-radius: 0.8rem;
  justify-content: center;
  flex-flow: column nowrap;
  border: 0.1rem dashed ink(0.3);

  &.filled {
    border: 0.1rem solid ink(0.2);
    animation: chip-in 0.35s var(--ease-smooth);
  }

  .flag {
    width: 2.6rem;
    height: 1.8rem;
    border: 0.1rem solid ink(0.25);
  }

  .name {
    overflow: hidden;
    max-width: 100%;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .ordinal {
    opacity: 0.55;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
}

.status {
  margin: 0;
  opacity: 0.75;
  font-size: 1.2rem;
}

@media screen and (max-width: $phone) {
  .birth-order {
    padding: 1rem;
  }

  .line {
    gap: 0.4rem;
  }

  .place {
    font-size: 1.1rem;
  }
}
</style>
