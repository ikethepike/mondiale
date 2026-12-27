<template>
  <section ref="panel" class="door">
    <p class="status" aria-live="polite">
      <strong>{{ status.lead }}</strong> {{ status.line }}
    </p>
    <ul class="queue">
      <li v-for="guest in guests" :key="guest.isoCode">
        <button
          type="button"
          class="guest"
          :class="guest.judged"
          :disabled="disabled || !!guest.judged"
          @click="$emit('pick', guest.isoCode)"
        >
          <CountryFlag class="flag" :country="guest.country" mode="background" />
          <span class="name">{{ countryName(guest.country) }}</span>
          <span v-if="guest.judged" class="mark">{{
            guest.judged === 'caught' ? 'Not on the list' : 'On the list'
          }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>
<script lang="ts" setup>
import CountryFlag from '~/components/country/CountryFlag.vue'
import { countryName, getCountry } from '~~/lib/country'
import { gatecrashers, outsiderNote, replayDoor } from '~~/lib/gatecrashers'
import { useFooterBerth } from '~~/lib/use-footer-berth'
import type { GatecrashersChallenge } from '~~/types/challenges/final-challenge.type'
import type { ISOCountryCode } from '~~/types/geography.types'
import { ORGANIZATION_FACTS } from '~~/types/organization.type'

/** Gatecrashers' console: the queue at the club's door. */
const props = defineProps<{
  challenge: GatecrashersChallenge
  picks: readonly ISOCountryCode[]
  disabled: boolean
}>()

defineEmits<{ pick: [isoCode: ISOCountryCode] }>()

const panel = ref<HTMLElement>()
useFooterBerth(panel)

const run = computed(() => replayDoor(props.challenge, props.picks))
const judgedAs = (isoCode: ISOCountryCode) => {
  if (run.value.caught.includes(isoCode)) return 'caught'
  return run.value.slips.includes(isoCode) ? 'slipped' : undefined
}
const guests = computed(() =>
  props.challenge.lineup.map(isoCode => ({
    isoCode,
    country: getCountry(isoCode),
    judged: judgedAs(isoCode),
  }))
)

const status = computed(() => {
  const { organization, slips } = props.challenge
  const last = props.picks.at(-1)
  if (!last) {
    return {
      lead: `Find ${gatecrashers(props.challenge).length}.`,
      line: slips === 1 ? 'You can slip once.' : `You can slip ${slips} times.`,
    }
  }
  const lead = `${countryName(getCountry(last))}.`
  if (judgedAs(last) === 'caught') return { lead, line: outsiderNote(organization, last) ?? '' }
  return {
    lead,
    line: `That one is in ${ORGANIZATION_FACTS[organization].shortName}. No slips left.`,
  }
})
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;
@use '~/assets/scss/rules/breakpoints' as *;

.door {
  gap: 1rem;
  left: 50%;
  bottom: calc(var(--bottom-clearance) + 1.6rem);
  display: flex;
  padding: 1.4rem 1.6rem;
  position: absolute;
  transform: translateX(-50%);
  pointer-events: auto;
  flex-flow: column nowrap;
  border-radius: $cardRadius;
  background: milk(0.92);
  backdrop-filter: blur(0.6rem);
  width: min(64rem, calc(100% - 2.4rem));
}

.status {
  margin: 0;
  display: flex;
  gap: 0 0.4rem;
  flex-wrap: wrap;
  font-size: 1.4rem;
  min-height: 3.8rem;
  text-align: center;
  align-content: center;
  justify-content: center;
}

.queue {
  gap: 0.8rem;
  margin: 0;
  padding: 0;
  display: grid;
  list-style: none;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.guest {
  gap: 0.5rem;
  color: ink();
  width: 100%;
  cursor: pointer;
  display: flex;
  padding: 0.8rem 0.4rem;
  position: relative;
  background: milk();
  align-items: center;
  border-radius: 0.8rem;
  flex-flow: column nowrap;
  border: 0.1rem solid ink(0.2);
  transition:
    transform var(--motion-base) var(--ease-smooth),
    opacity var(--motion-base) var(--ease-smooth);

  &:hover:not(:disabled) {
    border-color: ink(0.6);
  }

  &:disabled {
    cursor: default;
  }

  .flag {
    width: 5.4rem;
    height: 3.6rem;
    border-radius: 0.3rem;
    box-shadow: 0 0 0 0.1rem ink(0.15);
  }

  .name {
    overflow: hidden;
    max-width: 100%;
    font-size: 1.3rem;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .mark {
    top: 1.8rem;
    color: milk();
    padding: 0.2rem 0.6rem;
    position: absolute;
    font-size: 1.1rem;
    white-space: nowrap;
    border-radius: 0.3rem;
    background: ink();
    animation: chip-in 0.35s var(--ease-smooth);
  }

  &.caught {
    transform: rotate(-3deg);

    .flag,
    .name {
      opacity: 0.4;
    }

    .mark {
      background: flame();
    }
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;

    .mark {
      animation: none;
    }
  }
}

@media screen and (max-width: $phone) {
  .door {
    padding: 1rem;
  }

  .queue {
    gap: 0.5rem;
  }

  .guest {
    .flag {
      width: 4.2rem;
      height: 2.8rem;
    }

    .name {
      font-size: 1.1rem;
    }

    .mark {
      top: 1.4rem;
      font-size: 0.95rem;
      padding: 0.2rem 0.4rem;
    }
  }
}
</style>
