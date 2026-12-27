<template>
  <section class="ranked-bars gatecrashers-reveal" tabindex="0" aria-label="Who was not a member">
    <span class="headline">{{ headline }}</span>
    <span class="rows">
      <span
        v-for="(row, index) in rows"
        :key="row.isoCode"
        class="row"
        :class="{ missed: !row.caught }"
        :style="{ '--i': index }"
      >
        <CountryFlag class="flag" :country="row.country" mode="background" />
        <span class="story">
          <span class="who">
            <strong>{{ countryName(row.country) }}</strong>
            <small v-if="!row.caught">got past you</small>
          </span>
          <span>{{ row.note }}</span>
        </span>
      </span>
    </span>
    <span class="club">{{ clubLine }}</span>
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
import { countryName, getCountry } from '~~/lib/country'
import { gatecrashers, outsiderNote, replayDoor } from '~~/lib/gatecrashers'
import { organizationSize } from '~~/lib/odd-one-out'
import { listJoin, sentenceCase } from '~~/lib/strings'
import type { GatecrashersChallenge } from '~~/types/challenges/final-challenge.type'
import type { ISOCountryCode } from '~~/types/geography.types'
import { ORGANIZATION_FACTS } from '~~/types/organization.type'

/** Gatecrashers' scorecard: everyone who was not on the list, and why not. */
const props = defineProps<{
  challenge: GatecrashersChallenge
  picks: readonly ISOCountryCode[]
}>()

const run = computed(() => replayDoor(props.challenge, props.picks))
const rows = computed(() =>
  gatecrashers(props.challenge).map(isoCode => ({
    isoCode,
    country: getCountry(isoCode),
    caught: run.value.caught.includes(isoCode),
    note: outsiderNote(props.challenge.organization, isoCode),
  }))
)

const club = computed(() => ORGANIZATION_FACTS[props.challenge.organization])
const headline = computed(() => {
  const { caught, slips } = run.value
  const members = slips.map(isoCode => countryName(getCountry(isoCode)))
  const slipped = members.length
    ? ` ${listJoin(members)} ${members.length === 1 ? 'is' : 'are'} in ${club.value.shortName}.`
    : ''
  return `${caught.length} of ${rows.value.length} caught.${slipped}`
})
const clubLine = computed(
  () =>
    `${sentenceCase(club.value.shortName)} has ${organizationSize(props.challenge.organization)} member countries, all lit on the map.`
)

const sources = datasetAttribution('clubs')
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;

.headline,
.club {
  opacity: 0.85;
  font-size: 1.4rem;
  text-align: center;
}

.gatecrashers-reveal .rows {
  gap: 1rem;
}

.row {
  text-align: left;

  .flag {
    width: 4.2rem;
    height: 2.8rem;
    flex-shrink: 0;
    border-radius: 0.3rem;
    box-shadow: 0 0 0 0.1rem ink(0.15);
  }

  .story {
    display: flex;
    line-height: 1.35;
    flex-flow: column nowrap;
  }

  .who {
    gap: 0.6rem;
    display: flex;
    align-items: baseline;
  }

  small {
    color: flame();
    font-size: 1.2rem;
  }
}
</style>
