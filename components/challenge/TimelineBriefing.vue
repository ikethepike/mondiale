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
    <span class="eyebrow">Timeline</span>
    <h2>{{ recap ? 'Same rules, new line' : 'Before or after?' }}</h2>

    <BriefingSteps :steps="steps" :recap="recap">
      <template #demo="{ step }">
        <svg :class="step.key" viewBox="0 0 200 100">
          <text class="pole" x="6" y="96">Earlier</text>
          <text class="pole" x="194" y="96" text-anchor="end">Later</text>
          <path class="axis" d="M6 84H194" />
          <g class="stop left">
            <rect x="24" y="48" width="56" height="28" rx="4" />
            <text x="52" y="65">Umbrella</text>
          </g>
          <g class="stop right">
            <rect x="120" y="48" width="56" height="28" rx="4" />
            <text x="148" y="65">Laptop</text>
          </g>
          <rect class="slot" x="96" y="50" width="8" height="24" rx="4" />
          <g class="stop drawn">
            <rect x="72" y="8" width="56" height="28" rx="4" />
            <text x="100" y="25">Escalator</text>
          </g>
        </svg>
      </template>
    </BriefingSteps>
  </BriefingCard>
</template>
<script lang="ts" setup>
import BriefingCard from '~/components/challenge/BriefingCard.vue'
import BriefingSteps from '~/components/challenge/BriefingSteps.vue'
import type { TimelineChallenge } from '~~/types/challenges/group-modes.type'

/** Timeline's rules card: one card drawn, slotted between two others, and filed. */
const props = defineProps<{ challenge: TimelineChallenge; sent: boolean }>()
const emit = defineEmits<{ ready: [] }>()

const recap = computed(() => !!props.challenge.state.recap)

const steps = computed(() => [
  {
    key: 'draw',
    title: 'Draw an event',
    body: 'Take turns. Yours deals you one event with its year hidden.',
    terms: `${props.challenge.turnSeconds}s a turn`,
  },
  {
    key: 'place',
    title: 'Slot it between two others',
    body: 'Drag it onto the line, or tap a gap. Only the order counts, never the exact year.',
    terms: 'Fuller line, bigger pay',
  },
  {
    key: 'file',
    title: 'See where it belongs',
    body: 'Right or wrong, the card moves to its true spot and shows its year. Only a correct slot scores.',
    terms: 'Out of time is a miss',
  },
])
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;

.axis {
  stroke: ink(0.3);
  stroke-width: 1.5;
}

.pole {
  fill: ink(0.55);
  font-size: 9px;
}

.stop {
  rect {
    fill: milk();
    stroke: ink(0.35);
  }

  text {
    fill: var(--dark-blue);
    font-size: 11px;
    text-anchor: middle;
  }
}

.slot {
  fill: ink(0.16);
}

.drawn rect {
  stroke: var(--dark-blue);
  stroke-width: 2;
}

.place,
.file {
  .left {
    transform: translateX(-18px);
  }

  .right {
    transform: translateX(18px);
  }
}

.place {
  .slot {
    fill: ink(0.4);
  }

  .drawn {
    animation: demo-slot 4s var(--ease-smooth) infinite;
  }
}

.file {
  .slot {
    opacity: 0;
  }

  .drawn {
    transform: translateY(40px);

    rect {
      fill: var(--soft-mint);
    }
  }
}

@keyframes demo-slot {
  0%,
  20% {
    transform: none;
  }
  50%,
  85% {
    transform: translateY(40px);
  }
  100% {
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .place .drawn {
    animation: none;
    transform: translateY(20px);
  }
}
</style>
