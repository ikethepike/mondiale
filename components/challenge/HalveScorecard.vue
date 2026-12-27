<template>
  <div class="halve-scorecard">
    <HalveReveal
      :key="playerId"
      class="reveal"
      :challenge="challenge"
      :difficulty="difficulty"
      :lines="roundAnswers[playerId]?.lines ?? []"
    />
    <PlacementList v-if="rows.length > 1" :rows="rows" :players="players" />
  </div>
</template>
<script lang="ts" setup>
import HalveReveal from '~/components/challenge/HalveReveal.vue'
import PlacementList from '~/components/challenge/PlacementList.vue'
import { HALVE_STATS, weighHalve } from '~~/lib/halve'
import { seatLabel } from '~~/lib/player'
import { useHalveScene } from '~~/lib/use-halve-scene'
import { useGameStore } from '~~/store/game.store'
import type { HalveChallenge } from '~~/types/challenges/group-modes.type'
import type { GroupChallengeAnswer } from '~~/types/game.types'
import type { Player } from '~~/types/player.type'

/** Halve the World's scorecard: this seat's lines, then how evenly the table cut. */
const props = defineProps<{
  challenge: HalveChallenge
  roundAnswers: Record<string, GroupChallengeAnswer>
  players: Record<string, Player>
  playerId: string
  viewerId: string
}>()

const gameStore = useGameStore()
const difficulty = computed(() => gameStore.game?.difficulty ?? 'normal')
const scene = useHalveScene(() => props.challenge.region)

const rows = computed(() => {
  const active = scene.value
  if (!active) return []
  return Object.entries(props.roundAnswers)
    .map(([playerId, answer]) => {
      const weighings = weighHalve(props.challenge, difficulty.value, active, answer.lines ?? [])
      return {
        playerId,
        name: seatLabel(props.players, playerId, props.viewerId),
        points: weighings.reduce((sum, { scored }) => sum + scored, 0),
        fate: weighings
          .map(({ stat, share }) => {
            if (share === undefined) return `${HALVE_STATS[stat].label} –`
            const heavier = Math.round(Math.max(share, 1 - share) * 100)
            return `${HALVE_STATS[stat].label} ${heavier}–${100 - heavier}`
          })
          .join(' · '),
      }
    })
    .sort((a, b) => b.points - a.points)
    .map(({ points, ...row }) => ({ ...row, tail: `${points}/${props.challenge.maximumPoints}` }))
})
</script>
<style lang="scss" scoped>
.halve-scorecard {
  gap: 1.2rem;
  min-width: 0;
  display: flex;
  flex-flow: column nowrap;
}

.reveal :deep(.map) {
  flex: none;
  height: min(34rem, 40dvh);
}
</style>
