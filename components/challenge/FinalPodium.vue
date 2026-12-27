<template>
  <section ref="panel" class="podium">
    <DuelRace
      v-if="running"
      named
      :countries="lineup"
      :accessor-id="accessorId"
      :picked="picked"
      :color="PAIR_COLORS[0]"
      running
    />
    <div v-else class="card-options compact flags">
      <button
        v-for="isoCode in lineup"
        :key="isoCode"
        class="card-option"
        :class="{ chosen: isoCode === picked }"
        type="button"
        :disabled="disabled"
        @click="$emit('pick', isoCode)"
      >
        <CountryTileFlag class="option-flag" :country="getCountry(isoCode)" />
        <span>{{ countryName(isoCode) }}</span>
      </button>
    </div>
  </section>
</template>
<script lang="ts" setup>
import DuelRace from '~/components/challenge/DuelRace.vue'
import CountryTileFlag from '~/components/country/CountryTileFlag.vue'
import { PAIR_COLORS } from '~/components/challenge/individual/pair-colors'
import { countryName, getCountry } from '~~/lib/country'
import { useClientEvents } from '~~/lib/events/client-side'
import { useFooterBerth } from '~~/lib/use-footer-berth'
import type { MaxChallenge, MinChallenge } from '~~/types/challenges/final-challenge.type'
import type { ISOCountryCode } from '~~/types/geography.types'

/** Highs and Lows' console: six flags to choose from, then the race to their real values. */
defineProps<{
  lineup: ISOCountryCode[]
  accessorId: (MinChallenge | MaxChallenge)['accessorId']
  picked?: ISOCountryCode
  running: boolean
  disabled: boolean
}>()

defineEmits<{ pick: [isoCode: ISOCountryCode] }>()

const panel = ref<HTMLElement>()
useFooterBerth(panel)

const { gameStore } = useClientEvents()
// The map's wash would call the race before it is run.
onMounted(() => {
  gameStore.map.washHeld = true
})
onBeforeUnmount(() => {
  gameStore.map.washHeld = false
})
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;
@use '~/assets/scss/rules/breakpoints' as *;

.podium {
  left: 50%;
  position: absolute;
  pointer-events: auto;
  transform: translateX(-50%);
  width: min(84rem, calc(100% - 2.4rem));
  bottom: calc(var(--bottom-clearance) + 1.6rem);
}

.flags {
  grid-template-columns: repeat(6, minmax(0, 1fr));

  @media (max-width: $phone) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.card-option {
  &.chosen {
    opacity: 1;
    border-color: ink();
  }

  .option-flag {
    height: auto;
  }
}
</style>
