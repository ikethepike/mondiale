<template>
  <ol class="duel-race" :aria-hidden="!running">
    <li
      v-for="lane in lanes"
      :key="lane.isoCode"
      class="entry"
      :class="{ picked: lane.isoCode === picked }"
    >
      <span v-if="named" class="name">{{ countryName(lane.isoCode) }}</span>
      <span class="lane" :class="{ running }">
        <span class="runner" :style="lane.style">
          <CountryFlag class="rider" :country="getCountry(lane.isoCode)" mode="background" />
          <strong v-if="running" class="value" :class="{ inside: lane.inside }">
            <span v-if="!named" class="visually-hidden">{{ countryName(lane.isoCode) }}: </span>
            {{ lane.value }}
          </strong>
        </span>
      </span>
    </li>
  </ol>
</template>
<script lang="ts" setup>
import CountryFlag from '~/components/country/CountryFlag.vue'
import { getChallengeDetails } from '~~/lib/challenges'
import { duelBarWidths } from '~~/lib/charts'
import { countryName, getCountry } from '~~/lib/country'
import { DUEL_RACE_MS } from '~~/lib/gate-timing'
import { formatAmount } from '~~/lib/number'
import { getValueByAccessorID } from '~~/lib/values'
import type { GroupChallengeAccessorId } from '~~/types/challenges/group-challenge.type'
import type { ISOCountryCode } from '~~/types/geography.types'

/** Countries racing along one scale, each flag riding the tip of its own bar. */
const props = defineProps<{
  countries: ISOCountryCode[]
  accessorId: GroupChallengeAccessorId
  color: string
  running: boolean
  /** Names beside the lanes, where no cards carry them. */
  named?: boolean
  picked?: ISOCountryCode
}>()

const lanes = computed(() => {
  const amounts = props.countries.map(isoCode => getValueByAccessorID(isoCode, props.accessorId))
  const widths = duelBarWidths(
    amounts.map(amount => amount?.amount ?? 0),
    getChallengeDetails(props.accessorId).scale
  )
  const longest = Math.max(...widths)
  return props.countries.map((isoCode, index) => {
    const amount = amounts[index]
    return {
      isoCode,
      value: amount ? formatAmount(amount) : '—',
      inside: widths[index] > 50,
      style: {
        '--reach': `${widths[index]}%`,
        // One speed for both, so the shorter bar stops first.
        '--run': `${Math.round((widths[index] / longest) * DUEL_RACE_MS)}ms`,
        '--lane-color': props.color,
      },
    }
  })
})
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;
@use '~/assets/scss/rules/breakpoints' as *;

.duel-race {
  --rider: 3.6rem;
  --lane-height: 2.6rem;
  gap: 0.6rem;
  margin: 0;
  width: 100%;
  display: flex;
  list-style: none;
  padding: 0.8rem;
  border-radius: 1.2rem;
  background: milk(0.88);
  border: 0.1rem solid ink(0.25);
  flex-flow: column nowrap;

  @media (max-height: $short) {
    --rider: 2.6rem;
    --lane-height: 1.8rem;
    gap: 0.3rem;
    padding: 0.5rem;
  }
}

.entry {
  gap: 0.8rem;
  display: flex;
  align-items: center;
}

.name {
  flex: none;
  width: 10rem;
  overflow: hidden;
  font-size: 1.4rem;
  white-space: nowrap;
  text-overflow: ellipsis;

  @media (max-width: $phone) {
    width: 7.6rem;
    font-size: 1.3rem;
  }
}

.picked {
  .name {
    font-weight: 700;
  }

  .lane {
    outline: 0.2rem solid ink();
  }
}

.lane {
  flex: 1;
  display: block;
  height: var(--lane-height);
  border-radius: 0.4rem;
  background: ink(0.07);
  padding-right: var(--rider);
}

.runner {
  width: 0;
  height: 100%;
  display: block;
  position: relative;
  border-radius: 0.4rem 0 0 0.4rem;
  background: var(--lane-color);
}

.running .runner {
  width: var(--reach);
  animation: duel-run var(--run) linear;
}

.rider {
  left: 100%;
  height: 100%;
  width: var(--rider);
  position: absolute;
  border-radius: 0.3rem;
}

.value {
  top: 50%;
  font-size: 1.4rem;
  position: absolute;
  white-space: nowrap;
  color: var(--dark-blue);
  transform: translateY(-50%);
  left: calc(100% + var(--rider) + 0.6rem);
  animation: fade-in var(--motion-quick) var(--run) backwards;

  &.inside {
    left: auto;
    right: 0.8rem;
  }
}

@keyframes duel-run {
  from {
    width: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .running .runner,
  .value {
    animation: none;
  }
}
</style>
