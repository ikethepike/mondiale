<template>
  <div class="halve-reveal">
    <div v-if="weighings.length > 1" class="tabs" role="group" aria-label="What to weigh">
      <button
        v-for="(weighing, index) in weighings"
        :key="weighing.stat"
        type="button"
        class="tab chip"
        :class="{ on: index === shown }"
        :aria-pressed="index === shown"
        @click="show(index)"
      >
        {{ HALVE_STATS[weighing.stat].label }}
        <strong>{{ weighing.scored }}/{{ weighing.maximum }}</strong>
      </button>
    </div>
    <HalveStage
      v-if="current"
      class="map"
      :scene="scene"
      :label="summary"
      :model-value="current.line"
      :ideal="ideal"
      :stat="current.stat"
    />
    <div v-if="current" class="reading">
      <HalveBalance
        v-if="current.line && current.share !== undefined"
        :share="current.share"
        :sides="halveSideNames(current.line)"
      />
      <p class="summary">{{ summary }}</p>
      <p class="method">
        {{ HALVE_STATS[current.stat].method }}
        <SourceInfo :attributions="halveAttributions([current.stat])" />
      </p>
    </div>
  </div>
</template>
<script lang="ts" setup>
import HalveBalance from '~/components/challenge/HalveBalance.vue'
import HalveStage from '~/components/challenge/HalveStage.vue'
import SourceInfo from '~/components/feedback/SourceInfo.vue'
import {
  HALVE_STATS,
  HALVE_TUNING,
  halveAttributions,
  halveIdealLine,
  halveSideNames,
  weighHalve,
} from '~~/lib/halve'
import { useHalveScene } from '~~/lib/use-halve-scene'
import type { HalveChallenge } from '~~/types/challenges/group-modes.type'
import type { GameDifficulty } from '~~/types/game.types'
import type { HalveLine } from '~~/types/halve.types'

/** What each line really split: the total as dots, the balance, and the even line. */
const props = defineProps<{
  challenge: HalveChallenge
  difficulty: GameDifficulty
  lines: HalveLine[]
}>()

const FIRST_LOOK_MS = 4500

const scene = useHalveScene(() => props.challenge.region)
const weighings = computed(() =>
  scene.value ? weighHalve(props.challenge, props.difficulty, scene.value, props.lines) : []
)

const shown = ref(0)
const current = computed(() => weighings.value[shown.value])
const ideal = computed(() =>
  scene.value && current.value
    ? halveIdealLine(scene.value, props.challenge.cuts[current.value.cut]!, current.value.line)
    : undefined
)

const turn = setTimeout(() => {
  if (weighings.value.length > 1) shown.value = 1
}, FIRST_LOOK_MS)
const show = (index: number) => {
  clearTimeout(turn)
  shown.value = index
}
onBeforeUnmount(() => clearTimeout(turn))

const summary = computed(() => {
  const active = current.value
  if (!active) return ''
  const both = props.challenge.cuts[active.cut]!.length > 1
  if (active.share === undefined) {
    return both
      ? 'No line drawn. The dashed one halves both at once.'
      : `No line drawn for the ${HALVE_STATS[active.stat].noun}.`
  }
  if (Math.abs(active.share - 0.5) <= HALVE_TUNING[props.difficulty].perfect) {
    return 'As good as even. Full marks.'
  }
  return both
    ? 'The dashed line halves both at once.'
    : 'The dashed line is the same slant, slid to an even split.'
})
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;
@use '~/assets/scss/rules/breakpoints' as *;

.halve-reveal {
  gap: 1.2rem;
  min-height: 0;
  display: flex;
  align-items: center;
  flex-flow: column nowrap;
}

.tabs {
  gap: 0.8rem;
  flex: none;
  display: flex;
  pointer-events: auto;
}

.tab {
  gap: 0.6rem;
  display: flex;
  cursor: pointer;
  font: inherit;
  font-size: 1.3rem;
  color: inherit;
  padding: 0.7rem 1.3rem;
  border: 0.1rem solid ink(0.25);
  background: milk(0.9);

  &.on {
    color: milk();
    background: ink();
  }
}

.map {
  width: 100%;
  flex: 1 1 auto;
  min-height: 0;
}

.reading {
  gap: 0.6rem;
  width: 100%;
  flex: none;
  display: flex;
  text-align: center;
  align-items: center;
  flex-flow: column nowrap;
  pointer-events: auto;
}

p {
  margin: 0;
  font-size: 1.4rem;
}

.method {
  font-size: 1.2rem;
  color: ink(0.65);
}

@media #{$short-landscape} {
  .halve-reveal {
    display: grid;
    column-gap: 2.4rem;
    grid-template: auto minmax(0, 1fr) / minmax(0, 3fr) minmax(0, 2fr);
  }

  .map {
    height: 100%;
    grid-row: 1 / -1;
  }

  .tabs {
    grid-column: 2;
    align-self: end;
    justify-content: center;
  }

  .reading {
    grid-column: 2;
    align-self: start;
  }
}
</style>
