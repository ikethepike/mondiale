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
    <span class="eyebrow">Ghosts of Empires</span>
    <h2>{{ recap ? 'Same rules, new power' : 'Two questions, one empire' }}</h2>

    <BriefingSteps :steps="steps" :recap="recap">
      <template #demo="{ step }">
        <svg :class="step.key" viewBox="0 0 200 100">
          <path v-for="cell in CELLS" :key="cell.d" class="cell" :class="cell.held" :d="cell.d" />
          <path class="ghost" :d="GHOST" />
          <text v-if="step.key === 'name'" class="query" x="99" y="60">?</text>
          <template v-else>
            <text class="mark" x="82" y="42">✓</text>
            <text class="mark" x="118" y="70">✓</text>
          </template>
        </svg>
      </template>
    </BriefingSteps>
  </BriefingCard>
</template>
<script lang="ts" setup>
import BriefingCard from '~/components/challenge/BriefingCard.vue'
import BriefingSteps from '~/components/challenge/BriefingSteps.vue'
import { empirePots } from '~~/lib/empires'
import { LOCKOUT_SECONDS } from '~~/lib/use-lockout-beat'
import type { EmpireChallenge } from '~~/types/challenges/group-modes.type'

/** Ghosts of Empires' rules card: name the power, then name what it held. */
const props = defineProps<{ challenge: EmpireChallenge; sent: boolean }>()
const emit = defineEmits<{ ready: [] }>()

const recap = computed(() => !!props.challenge.state.recap)
const pots = computed(() => empirePots(props.challenge.maximumPoints))

const steps = computed(() => [
  {
    key: 'name',
    title: 'Name the power',
    body: `Its territory grows and shrinks across the map. Buzz early for more points; a wrong name locks you out for ${LOCKOUT_SECONDS} seconds.`,
    terms: `${props.challenge.durationSeconds}s · up to ${pots.value.name} pts`,
  },
  {
    key: 'extent',
    title: 'Name the countries it held',
    body: "Type every modern country inside it at its largest. This half pays in full even if you missed the name. Wrong countries cost you; ones it only partly held don't count either way.",
    terms: `${props.challenge.tapSeconds}s · up to ${pots.value.extent} pts`,
  },
])

const GHOST = 'M52 30L78 14L118 18L150 34L146 66L122 86L84 82L58 64Z'
const CELLS = [
  { d: 'M10 12L74 6L70 48L16 52Z' },
  { d: 'M74 6L130 8L104 52L70 48Z', held: 'held' },
  { d: 'M130 8L190 14L184 50L104 52Z' },
  { d: 'M16 52L70 48L78 94L22 90Z' },
  { d: 'M70 48L104 52L142 51L136 92L78 94Z', held: 'held' },
  { d: 'M142 51L184 50L180 88L136 92Z' },
]
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;

.cell {
  fill: var(--map-not-highlight);
  stroke: ink(0.35);
  stroke-linejoin: round;

  .name & {
    stroke: none;
  }

  .extent &.held {
    fill: var(--soft-mint);
  }
}

.ghost {
  fill: ember(0.35, 38%);
  stroke: ember(0.8, 38%);
  stroke-width: 1.5;
  stroke-linejoin: round;

  .extent & {
    fill: none;
    stroke-dasharray: 5 4;
  }

  .name & {
    transform-box: fill-box;
    transform-origin: center;
    animation: demo-sweep 5s var(--ease-smooth) infinite;
  }
}

.query,
.mark {
  fill: var(--dark-blue);
  font-weight: bold;
  text-anchor: middle;
}

.query {
  font-size: 30px;
}

.mark {
  font-size: 16px;
}

@keyframes demo-sweep {
  0%,
  100% {
    transform: scale(0.55);
  }
  45%,
  65% {
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .name .ghost {
    animation: none;
  }
}
</style>
