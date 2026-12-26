<template>
  <section class="ranked-bars birth-order-reveal" tabindex="0" aria-label="Order of independence">
    <span class="headline">{{ headline }}</span>
    <span class="rows">
      <span
        v-for="(row, index) in rows"
        :key="row.isoCode"
        class="row"
        :class="{ missed: !row.placed }"
        :style="{ '--i': index }"
      >
        <span class="name">{{ countryName(row.country) }}</span>
        <span class="track">
          <span class="flag-stop" :style="{ left: `${row.position}%` }">
            <CountryFlag class="flag" :country="row.country" mode="background" />
          </span>
        </span>
        <strong class="year">{{ row.year }}</strong>
      </span>
    </span>
    <span class="credit-row">
      <SourceInfo :attributions="sources" label="Sources" />
      <span class="credit">{{ sources[0].credit }}</span>
    </span>
  </section>
</template>
<script lang="ts" setup>
import CountryFlag from '~/components/country/CountryFlag.vue'
import SourceInfo from '~/components/feedback/SourceInfo.vue'
import { datasetAttribution } from '~~/lib/attribution'
import { birthOrder, birthYear, replayBirthOrder } from '~~/lib/birth-order'
import { countryName, getCountry } from '~~/lib/country'
import { listJoin } from '~~/lib/strings'
import type { BirthOrderChallenge } from '~~/types/challenges/final-challenge.type'
import type { ISOCountryCode } from '~~/types/geography.types'

/** Birth Order's scorecard: each flag stands at its own year on one shared timeline. */
const props = defineProps<{
  challenge: BirthOrderChallenge
  picks: readonly ISOCountryCode[]
}>()

const run = computed(() => replayBirthOrder(props.challenge, props.picks))
const rows = computed(() => {
  const order = birthOrder(props.challenge)
  const first = birthYear(order[0])!
  const span = birthYear(order[order.length - 1])! - first
  return order.map(isoCode => {
    const year = birthYear(isoCode)!
    return {
      isoCode,
      year,
      country: getCountry(isoCode),
      placed: run.value.placed.includes(isoCode),
      position: ((year - first) / span) * 100,
    }
  })
})

const headline = computed(() => {
  const { placed, slips } = run.value
  const early = slips.length
    ? ` You tapped ${listJoin(slips.map(isoCode => countryName(getCountry(isoCode))))} too early.`
    : ''
  return `${placed.length} of ${rows.value.length} placed.${early}`
})

const sources = datasetAttribution('countries')
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;

.headline {
  opacity: 0.85;
  font-size: 1.4rem;
  text-align: center;
}

.row {
  .name {
    flex: 0 0 34%;
    overflow: hidden;
    text-align: left;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .track {
    flex: 1;
    height: 1.8rem;
    margin: 0 1.3rem;
    position: relative;
    background: linear-gradient(ink(0.2), ink(0.2)) center / 100% 0.1rem no-repeat;
  }

  .flag-stop {
    top: 0;
    position: absolute;
    transform: translateX(-50%);
  }

  .flag {
    width: 2.6rem;
    height: 1.8rem;
    border: 0.1rem solid ink(0.25);
  }

  .year {
    font-variant-numeric: tabular-nums;
  }

  &.missed .name,
  &.missed .year {
    opacity: 0.55;
  }
}
</style>
