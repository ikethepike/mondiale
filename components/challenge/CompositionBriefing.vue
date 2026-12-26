<template>
  <BriefingCard
    stepped
    :recap="recap"
    :participants="challenge.state.order"
    :ready="challenge.state.ready"
    cta="I'm ready"
    :sent="sent"
    @ready="emit('ready')"
  >
    <span class="eyebrow">Composition</span>
    <h2>{{ recap ? 'Same rules, new crowd' : "Who's in the crowd?" }}</h2>

    <BriefingSteps :steps="steps" :recap="recap">
      <template #demo="{ step }">
        <div class="crowds" :class="step.key">
          <span
            v-for="(size, index) in SIZES[step.key]"
            :key="index"
            class="blob"
            :class="`b${index}`"
            :style="{ '--size': size }"
          >
            <span class="dots" />
            <CountryFlag
              v-if="step.key === 'match' && index === 0"
              class="dots flag"
              :country="getCountry(example)"
              mode="background"
            />
          </span>
          <CountryTileFlag
            v-if="step.key === 'match'"
            class="carried"
            :country="getCountry(example)"
          />
          <span v-if="step.key === 'strikes'" class="tie">≈ any order</span>
        </div>
      </template>
    </BriefingSteps>
  </BriefingCard>
</template>
<script lang="ts" setup>
import BriefingCard from '~/components/challenge/BriefingCard.vue'
import BriefingSteps from '~/components/challenge/BriefingSteps.vue'
import CountryFlag from '~/components/country/CountryFlag.vue'
import CountryTileFlag from '~/components/country/CountryTileFlag.vue'
import { COMPOSITION_HEAD_WEIGHT } from '~~/lib/composition'
import { getCountry } from '~~/lib/country'
import type { CompositionChallenge } from '~~/types/challenges/group-modes.type'
import type { ISOCountryCode } from '~~/types/geography.types'

/** Composition's rules card: what a crowd is, matching its flag, ties and strikes. */
const props = defineProps<{ challenge: CompositionChallenge; sent: boolean }>()
const emit = defineEmits<{ ready: [] }>()

type StepKey = 'crowd' | 'match' | 'strikes'

const recap = computed(() => !!props.challenge.state.recap)

const steps = computed<{ key: StepKey; title: string; body: string; terms: string }[]>(() => [
  {
    key: 'crowd',
    title: 'Each crowd shares a birthplace',
    body: 'Everyone here was born abroad. Each group of dots is the people born in one country: more dots, more people.',
    terms: props.challenge.showShares ? 'Shares shown' : 'Sizes only',
  },
  {
    key: 'match',
    title: 'Give each crowd its flag',
    body: 'Drag a flag onto the group born there, or tap the flag and then the group.',
    terms: `Biggest crowd pays ${Math.round(COMPOSITION_HEAD_WEIGHT * 100)}%`,
  },
  {
    key: 'strikes',
    title: 'Watch your strikes',
    body: 'A wrong drop costs a strike, and the last one ends your run. Groups marked “≈ any order” are too close to call, so either flag fits.',
    terms: `${props.challenge.strikes} strikes`,
  },
])

const SIZES: Record<StepKey, number[]> = { crowd: [1, 0.62, 0.4], match: [1], strikes: [0.62, 0.6] }

/** Never a card on the live board, which would hint at an answer. */
const EXAMPLES: ISOCountryCode[] = ['JP', 'SE', 'BR', 'GR', 'ZA', 'CA', 'NO', 'NZ']
const example = computed(() =>
  EXAMPLES.find(
    isoCode => isoCode !== props.challenge.country && !props.challenge.options.includes(isoCode)
  )!
)
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/breakpoints' as *;
@use '~/assets/scss/rules/dot-crowd' as *;
@use '~/assets/scss/rules/ink' as *;

.crowds {
  --unit: 8rem;
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 0.6rem;

  @media (max-width: $tablet), #{$short-landscape} {
    --unit: 4rem;
    gap: 0.2rem;
  }
}

.blob {
  position: relative;
  flex: none;
  width: calc(var(--size) * var(--unit));
  height: calc(var(--size) * var(--unit));
}

.dots {
  @include dot-crowd;
  position: absolute;
  inset: 0;
  background: ink(0.55, 41%);

  &.flag {
    width: 100%;
    height: 100%;
    aspect-ratio: auto;
    animation: demo-fill 4s var(--ease-smooth) infinite;
  }
}

.carried {
  position: absolute;
  left: calc(50% - var(--unit) * 0.3);
  top: calc(50% - var(--unit) * 0.1);
  width: calc(var(--unit) * 0.6);
  border-radius: 0.3rem;
  box-shadow: 0 0.3rem 0.8rem ink(0.3);
  animation: demo-carry 4s var(--ease-smooth) infinite;
}

.strikes {
  padding-bottom: 1.8rem;
}

.tie {
  position: absolute;
  bottom: 0;
  padding-top: 0.2rem;
  border-top: 0.12rem solid ink(0.25);
  color: ink(0.6);
  font-size: 1.05rem;
  white-space: nowrap;
}

@keyframes demo-carry {
  0% {
    opacity: 0;
    transform: translate(var(--unit), 40%);
  }
  12% {
    opacity: 1;
    transform: translate(var(--unit), 40%);
  }
  40% {
    opacity: 1;
    transform: none;
  }
  50%,
  100% {
    opacity: 0;
    transform: none;
  }
}

@keyframes demo-fill {
  0%,
  40% {
    clip-path: circle(0% at 50% 50%);
  }
  60%,
  92% {
    clip-path: circle(75% at 50% 50%);
  }
  100% {
    clip-path: circle(0% at 50% 50%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .dots.flag {
    animation: none;
  }

  .carried {
    display: none;
  }
}
</style>
