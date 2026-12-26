<template>
  <BriefingCard
    class="manhunt-briefing"
    :class="{ despotic: isDespot }"
    stepped
    :recap="recap"
    :participants="participants"
    :ready="challenge.state.ready"
    :cta="isDespot ? 'Flee with dignity' : 'Open the hunt'"
    :sent="sent"
    @ready="emit('ready')"
  >
    <DespotHat class="briefing-hat" />
    <h2>{{ isDespot ? 'Glorious Leader!' : 'Your case file' }}</h2>

    <BriefingSteps :steps="steps" :recap="recap">
      <template #demo="{ step }">
        <svg :class="step.key" viewBox="0 0 200 100">
          <path class="border" d="M36 64L100 34L164 64" />
          <circle class="country" cx="36" cy="64" r="17" />
          <circle class="country" cx="100" cy="34" r="17" />
          <circle class="country far" cx="164" cy="64" r="17" />

          <template v-if="step.key === 'ping'">
            <SonarGlyph x="26" y="54" width="20" height="20" />
            <text class="reading" x="36" y="96">2 borders away</text>
            <DespotHat x="150" y="54" width="28" height="18" />
          </template>
          <template v-else-if="step.key === 'stakeout'">
            <DespotHat x="86" y="25" width="28" height="18" />
            <path class="cross" d="M84 18L116 50M116 18L84 50" />
            <text class="reading" x="100" y="72">Caught</text>
          </template>
          <template v-else-if="step.key === 'leak' || step.key === 'secrets'">
            <g class="leak">
              <rect x="62" y="70" width="76" height="22" rx="5" />
              <text class="reading" x="100" y="85">“In Europe”</text>
            </g>
            <text class="reading query" x="164" y="70">?</text>
          </template>
          <template v-else-if="step.key === 'run'">
            <DespotHat class="runner" x="22" y="55" width="28" height="18" />
          </template>
          <template v-else>
            <rect class="vault-wall" x="145" y="45" width="38" height="38" rx="5" />
            <DespotHat x="150" y="55" width="28" height="18" />
            <text class="reading" x="164" y="98">Untouchable</text>
          </template>
        </svg>
      </template>
    </BriefingSteps>

    <ul v-if="!recap" class="briefing-points">
      <template v-if="isDespot">
        <li v-if="challenge.favours">
          ⚓ {{ challenge.favours }} smuggler's favours: a sea passage or a beat lying low. The hunt
          only learns that one was used.
        </li>
      </template>
      <template v-else>
        <li>⚖ A subpoena picks the next leak's topic and takes the Despot's choice away.</li>
        <li>
          The bounty splits by how close your last marker lands, and the catch itself pays a bonus.
        </li>
      </template>
    </ul>
    <template #seat="{ playerId }">
      <DespotHat v-if="playerId === challenge.despotId" class="seat-hat" />
    </template>
  </BriefingCard>
</template>
<script lang="ts" setup>
import BriefingCard from '~/components/challenge/BriefingCard.vue'
import BriefingSteps from '~/components/challenge/BriefingSteps.vue'
import DespotHat from '~/components/challenge/DespotHat.vue'
import SonarGlyph from '~/components/challenge/SonarGlyph.vue'
import type { ManhuntChallenge } from '~~/types/challenges/group-modes.type'

/** The Despot's rules card: a different set of worked steps for each side of the hunt. */
const props = defineProps<{
  challenge: ManhuntChallenge
  isDespot: boolean
  /** This seat has already played this side of the hunt. */
  recap: boolean
  sent: boolean
}>()
const emit = defineEmits<{ ready: [] }>()

const participants = computed(() => [props.challenge.despotId, ...props.challenge.state.detectives])

const stakeouts = computed(() => {
  const count = props.challenge.claimsPerBeat
  return `${count} ${count === 1 ? 'stakeout' : 'stakeouts'}`
})

const rationed = computed(
  () => props.challenge.claimsPerBeat < props.challenge.state.detectives.length
)
const stakeoutRule = computed(() => {
  if (rationed.value)
    return 'The team shares a limited number each beat, one detective per country.'
  return props.challenge.state.detectives.length > 1
    ? 'Two detectives can never watch the same country.'
    : 'Find them and the hunt ends, unless they are looting a vault.'
})

const DESPOT_STEPS = computed(() => [
  {
    key: 'run',
    title: 'Run',
    body: 'Slip up to two borders each beat. Stakeouts check where you are now, before your move, so a hideout has to survive the whole beat.',
    terms: `Survive ${props.challenge.turnCount} beats`,
  },
  {
    key: 'secrets',
    title: 'Choose what leaks',
    body: 'One true fact about your next hideout gets out every beat, and you pick which of two. You see every ping and stakeout land.',
    terms: 'One leak a beat',
  },
  {
    key: 'vault',
    title: 'Loot a vault',
    body: 'Your first beat inside one, nobody can catch you and you bank a share of the treasury. Expect them at the exits.',
    terms: 'Safe for one beat',
  },
])

const DETECTIVE_STEPS = computed(() => [
  {
    key: 'ping',
    title: 'Ping a country…',
    body: 'Learn how many borders away the Despot is. Only you see the reading, and a ping never catches them.',
    terms: 'One action a beat',
  },
  {
    key: 'stakeout',
    title: '…or stake one out',
    body: `A stakeout checks where the Despot is now, before they move. ${stakeoutRule.value}`,
    terms: rationed.value ? `${stakeouts.value} a beat, shared` : 'One action a beat',
  },
  {
    key: 'leak',
    title: 'Follow the leaks',
    body: 'Each beat the Despot runs up to two borders and one true fact about the next hideout leaks. A vault shelters them the beat they loot it, so guard the exits.',
    terms: `${props.challenge.turnCount} beats to catch them`,
  },
])

const steps = computed(() => (props.isDespot ? DESPOT_STEPS.value : DETECTIVE_STEPS.value))
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;

.manhunt-briefing {
  &.despotic {
    color: #fff;
    border-color: hsl(18, 75%, 34%);
    background: hsl(20, 80%, 44%);

    :deep(.briefing-waiting) {
      opacity: 0.9;
    }

    :deep(.seat-name) {
      color: #fff;
    }

    :deep(.step) {
      color: var(--dark-blue);
      background: milk(0.94);
    }
  }
}

.briefing-hat {
  width: 5.2rem;
  transform: rotate(-9deg);
}

.ready-seat .seat-hat {
  width: 2.4rem;
  z-index: 1;
  // Seated ON the pawn's head, tipped — not hovering in the air above it.
  margin-bottom: -1.15rem;
  transform: rotate(-10deg);
}

.border {
  fill: none;
  stroke: ink(0.35);
  stroke-width: 2;
  stroke-dasharray: 4 4;
}

.country {
  fill: var(--map-land-solid);
  stroke: ink(0.35);
}

.reading {
  fill: var(--dark-blue);
  font-size: 11px;
  font-weight: 600;
  text-anchor: middle;
}

.query {
  font-size: 18px;
}

.cross {
  stroke: var(--hior-ange);
  stroke-width: 4;
  stroke-linecap: round;
}

.leak rect {
  fill: milk();
  stroke: ink(0.35);
}

.vault-wall {
  fill: none;
  stroke: var(--dark-blue);
  stroke-width: 2.5;
}

.runner {
  animation: demo-run 4s var(--ease-smooth) infinite;
}

@keyframes demo-run {
  0%,
  15% {
    transform: none;
  }
  40% {
    transform: translate(64px, -30px);
  }
  65%,
  90% {
    transform: translate(128px, 0);
  }
  100% {
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .runner {
    animation: none;
  }
}
</style>
