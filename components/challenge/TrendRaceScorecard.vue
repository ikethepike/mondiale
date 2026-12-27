<template>
  <PlacementList class="trend-race-scorecard" :rows="rows" :players="players" />
</template>
<script lang="ts" setup>
import PlacementList from '~/components/challenge/PlacementList.vue'
import { countryName } from '~~/lib/country'
import { formatCompact } from '~~/lib/number'
import { seatLabel } from '~~/lib/player'
import { trendRaceYear } from '~~/lib/trend-race'
import type { TrendRaceChallenge } from '~~/types/challenges/group-modes.type'
import type { GroupChallengeAnswer, Round } from '~~/types/game.types'
import type { Player } from '~~/types/player.type'

/** Who backed whom in The Long Run, and from which year. */
const props = defineProps<{
  challenge: TrendRaceChallenge
  roundAnswers: Record<string, GroupChallengeAnswer>
  round: Round
  players: Record<string, Player>
  viewerId: string
}>()

const rows = computed(() =>
  Object.entries(props.roundAnswers)
    .map(([playerId, { backings }]) => ({
      playerId,
      backings,
      scored: props.round.playerTurns[playerId]?.points.scored ?? 0,
    }))
    .sort((a, b) => b.scored - a.scored)
    .map(({ playerId, backings, scored }) => ({
      playerId,
      name: seatLabel(props.players, playerId, props.viewerId),
      fate:
        backings
          ?.map(
            ({ isoCode, at }) =>
              `${countryName(isoCode)} ${Math.floor(trendRaceYear(props.challenge, at))}`
          )
          .join(' → ') ?? 'never backed a runner',
      tail: `${formatCompact(scored)} pts`,
    }))
)
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/breakpoints' as *;

.trend-race-scorecard {
  padding: 0 3rem 3rem;

  @media (max-width: $tablet) {
    padding: 0 1.6rem 2rem;
  }
}
</style>
