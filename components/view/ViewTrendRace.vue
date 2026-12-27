<template>
  <div
    v-if="challenge?.windowEndYear"
    class="trend-race challenge-shell"
    :style="{ '--player-color': seatColor }"
  >
    <Interstitial
      v-if="showInterstitial"
      tone="info"
      kind="trend-race"
      :title="`Whose ${metricLabel} ${verb} the most?`"
      :stakes="stakes"
      @done="begin({ onTimeout: finish })"
    />

    <ChallengePrompt
      :compact="tight"
      :hint="hint"
      :hint-tone="hintTone"
      :attributions="[trendAttribution(challenge.metric)]"
    >
      <h1 v-if="!revealed" class="map-caption">
        Back the country whose {{ metricLabel }} {{ verb }} the most
      </h1>
      <ChallengeResult
        v-else
        :status="wonBy ? 'correct' : 'incorrect'"
        :correct-message="`${winnerName}, backed from ${wonBy}`"
        :incorrect-message="`${winnerName} won it`"
      >
        {{ outcomeLine }}
      </ChallengeResult>
      <GuessTicker :entries="entries" :players="gameStore.game?.players ?? {}" />
    </ChallengePrompt>

    <section
      ref="stageEl"
      class="stage"
      :class="{
        revealed,
        scrollport: revealed,
        'fade-top': scrollableUp,
        'fade-bottom': scrollableDown,
      }"
      @scroll.passive="syncScrollEdges"
    >
      <TrendRaceChart
        class="chart"
        :challenge="challenge"
        :starts-at="round?.playStartsAt"
        :settled="revealed"
        :held="held?.isoCode"
        :held-from="held?.at"
      />
      <template v-if="revealed">
        <ol class="finishers">
          <li
            v-for="(runner, index) in finishers"
            :key="runner.isoCode"
            :class="{ winner: index === 0, held: runner.isoCode === held?.isoCode }"
          >
            <span class="place">{{ formatOrdinal(index + 1) }}</span>
            <CountryChip tag="span" compact :country="getCountry(runner.isoCode)" />
            <strong>{{ formatTrendChange(runner.change, challenge.metric) }}</strong>
            <span class="ends">
              {{ formatTrendValue(steadyRound(runner.from), challenge.metric) }} →
              {{ formatTrendValue(steadyRound(runner.to), challenge.metric) }}
            </span>
          </li>
        </ol>
        <div class="spread">
          <span class="eyebrow">Every country's {{ metricLabel }} today</span>
          <StatStripPlot
            :metric="challenge.metric"
            :target="winner"
            :decoy="held && held.isoCode !== winner ? held.isoCode : undefined"
            :noted="challenge.options.filter(o => o !== winner && o !== held?.isoCode)"
          />
        </div>
      </template>
    </section>

    <footer ref="footerEl" class="shell-footer">
      <template v-if="!revealed">
        <div class="stake">
          <ChallengeTimerRadial
            class="stake-clock"
            :value="secondsLeft"
            :total="challenge.durationSeconds"
          />
          <p>
            <template v-if="gameStore.watching && !held">
              Backings stay sealed until the finish.
            </template>
            <template v-else-if="held">
              <strong>{{ countryName(held.isoCode) }}</strong> pays {{ payFor(held.at) }} if it
              wins.
              <span class="now">Switching now: {{ payFor(position) }}</span>
            </template>
            <template v-else>
              <strong>Back one now</strong> for {{ payFor(position) }} points if it wins.
              <span v-if="position === 0" class="now">The race is about to start</span>
            </template>
          </p>
        </div>
        <div class="options card-options" :class="{ even: runners.length === 4 }">
          <button
            v-for="runner in runners"
            :key="runner.isoCode"
            class="option card-option"
            :class="{ held: runner.isoCode === held?.isoCode }"
            type="button"
            :aria-pressed="runner.isoCode === held?.isoCode"
            :disabled="gameStore.watching || !started"
            @click="back(runner.isoCode)"
          >
            <CountryTileFlag class="option-flag" :country="getCountry(runner.isoCode)" />
            <span class="name">{{ countryName(runner.isoCode) }}</span>
            <span class="change">{{ runner.change }}</span>
          </button>
        </div>
      </template>
      <RoundContinue v-else :subject="subject" />
    </footer>
  </div>
</template>
<script lang="ts" setup>
import ChallengePrompt from '~/components/challenge/ChallengePrompt.vue'
import ChallengeTimerRadial from '~/components/challenge/ChallengeTimerRadial.vue'
import RoundContinue from '~/components/challenge/RoundContinue.vue'
import TrendRaceChart from '~/components/challenge/TrendRaceChart.vue'
import CountryChip from '~/components/country/CountryChip.vue'
import CountryTileFlag from '~/components/country/CountryTileFlag.vue'
import ChallengeResult from '~/components/feedback/ChallengeResult.vue'
import GuessTicker from '~/components/feedback/GuessTicker.vue'
import Interstitial from '~/components/feedback/Interstitial.vue'
import StatStripPlot from '~/components/feedback/StatStripPlot.vue'
import { trendAttribution } from '~~/lib/attribution'
import { countryName, getCountry } from '~~/lib/country'
import { formatOrdinal, steadyRound } from '~~/lib/number'
import { formatTrendChange, formatTrendValue, TREND_METRICS } from '~~/lib/trends'
import { TRENDS } from '~~/lib/trends-data'
import {
  readTrendBackings,
  trendAmountAt,
  trendRaceChange,
  trendRacePosition,
  trendRaceReach,
  trendRaceYear,
  trendWinnerPay,
  type TrendBacking,
} from '~~/lib/trend-race'
import { useFooterBerth } from '~~/lib/use-footer-berth'
import { useScrollEdges } from '~~/lib/use-scroll-edges'
import { useServerWindow } from '~~/lib/use-server-window'
import { useIsPhone, useIsShortViewport } from '~~/lib/use-viewport'
import { useGroupChallenge } from '~~/lib/useGroupChallenge'
import type { ISOCountryCode } from '~~/types/geography.types'

const {
  challenge,
  currentRound,
  showInterstitial,
  started,
  submitted,
  secondsLeft,
  begin,
  hint,
  hintTone,
  announce,
  entries,
  submitOnce,
  subject,
  gameStore,
  spendPick,
  spentPicks,
  boothAnswer,
  outcomeShown: revealed,
} = useGroupChallenge('trend-race-challenge')

const footerEl = ref<HTMLElement>()
useFooterBerth(footerEl)
const stageEl = ref<HTMLElement>()
const { scrollableUp, scrollableDown, syncScrollEdges } = useScrollEdges(() => stageEl.value)
const isPhone = useIsPhone()
const isShort = useIsShortViewport()
const tight = computed(() => isPhone.value || isShort.value)

const round = computed(() => currentRound.value?.round)
const seatColor = computed(() => gameStore.game?.players[gameStore.seatId]?.color)

const metricLabel = computed(() =>
  challenge.value ? TREND_METRICS[challenge.value.metric].label : ''
)
const verb = computed(() => (challenge.value?.direction === 'fallen' ? 'fell' : 'rose'))
const stakes = computed(() => {
  const active = challenge.value
  return active
    ? `${active.options.length} countries race from ${active.windowStartYear} to ${active.windowEndYear}. Back one early for the full pot. You can switch, but a later backing pays less.`
    : ''
})

const { elapsedMs } = useServerWindow(
  () => round.value?.playStartsAt,
  () => challenge.value?.durationSeconds ?? 0
)
const position = computed(() => trendRacePosition(elapsedMs.value))

const runners = computed(() => {
  const active = challenge.value
  if (!active) return []
  const year = trendRaceYear(active, position.value)
  const field = active.options.flatMap(isoCode => {
    const series = TRENDS[isoCode]?.[active.metric]
    return series ? [{ isoCode, series }] : []
  })
  const reach = trendRaceReach(field, active)
  return field.map(({ isoCode, series }) => ({
    isoCode,
    change: formatTrendChange(trendRaceChange(series, active, year), active.metric, reach),
  }))
})

const payFor = (at: number) => trendWinnerPay(challenge.value?.maximumPoints ?? 0, at)

/** A tap on its way to the server's record. */
const pending = ref<TrendBacking>()
const banked = computed(() =>
  gameStore.watching
    ? boothAnswer.value?.backings?.at(-1)
    : (readTrendBackings(spentPicks.value).at(-1) ??
      round.value?.groupAnswers[gameStore.seatId]?.backings?.at(-1))
)
const held = computed(() => pending.value ?? banked.value)

const back = async (isoCode: ISOCountryCode) => {
  if (submitted.value || !started.value || pending.value || held.value?.isoCode === isoCode) return
  pending.value = { isoCode, at: position.value }
  // Naming the pick would let the table copy whoever knows the answer.
  announce({ kind: 'presence' })
  const landed = await spendPick(isoCode)
  pending.value = undefined
  if (!landed) announce({ hint: 'That one did not go through. Tap it again.', tone: 'alert' })
}

const finish = () => submitOnce(held.value ? [held.value.isoCode] : [])

const winner = computed(() => challenge.value?.standings[0])
const winnerName = computed(() => (winner.value ? countryName(winner.value) : ''))
const backedYear = computed(() =>
  challenge.value && held.value
    ? Math.floor(trendRaceYear(challenge.value, held.value.at))
    : undefined
)
const wonBy = computed(() =>
  held.value && held.value.isoCode === winner.value ? backedYear.value : undefined
)
const outcomeLine = computed(() => {
  const active = challenge.value
  if (!active) return ''
  if (!held.value) return 'You never backed a runner.'
  const place = active.standings.indexOf(held.value.isoCode) + 1
  if (place === 1)
    return `It moved furthest from ${active.windowStartYear} to ${active.windowEndYear}.`
  const finish = `${countryName(held.value.isoCode)}, backed from ${backedYear.value}, finished ${formatOrdinal(place)}`
  return place === 2 ? `${finish} and still pays a little.` : `${finish}.`
})

const finishers = computed(() => {
  const active = challenge.value
  if (!active) return []
  return active.standings.flatMap(isoCode => {
    const series = TRENDS[isoCode]?.[active.metric]
    if (!series) return []
    return [
      {
        isoCode,
        change: trendRaceChange(series, active, active.windowEndYear),
        from: trendAmountAt(series, active.windowStartYear),
        to: trendAmountAt(series, active.windowEndYear),
      },
    ]
  })
})
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;
@use '~/assets/scss/rules/breakpoints' as *;
@use '~/assets/scss/rules/scroll-fade' as *;

.stage {
  flex: 1;
  gap: 2rem;
  display: flex;
  min-height: 0;
  margin: 0 auto;
  align-items: center;
  pointer-events: auto;
  flex-flow: column nowrap;
  width: min(110rem, calc(100% - 3.2rem));

  .chart {
    flex: 1;
    min-height: 0;
  }

  &.revealed {
    overflow-y: auto;
    @include scroll-mask($top: 2rem, $bottom: 2.4rem);

    > * {
      flex: none;
    }
    .chart {
      height: 42dvh;
      padding-top: 2rem;
    }
  }
}

.shell-footer {
  display: flex;
  align-items: center;
  pointer-events: auto;
  flex-flow: column nowrap;
}

.stake {
  --clock-size: 4.8rem;
  --clock-seconds-size: 1.6rem;

  gap: 1.2rem;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 1rem;

  p {
    margin: 0;
    font-size: 1.6rem;
    color: var(--dark-blue);
    font-variant-numeric: tabular-nums;
  }

  .now {
    opacity: 0.7;
    margin-left: 0.6rem;
  }
}

.options {
  gap: 1rem;
  margin: 0 auto;
  width: min(100rem, 100%);
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
}

.option {
  gap: 0.4rem;
  padding: 0.8rem;
  font-size: 1.4rem;

  .option-flag {
    height: 3.4rem;
  }

  .change {
    font-weight: bold;
    font-variant-numeric: tabular-nums;
  }

  &.held {
    border-color: var(--player-color);
    box-shadow: 0 0 0 0.25rem var(--player-color);
  }
}

.finishers {
  gap: 0.8rem;
  margin: 0;
  padding: 0;
  display: grid;
  list-style: none;
  font-size: 1.4rem;
  color: var(--dark-blue);
  width: min(64rem, 100%);

  li {
    gap: 1rem;
    display: grid;
    align-items: center;
    padding: 0.6rem 1rem;
    border-radius: 0.8rem;
    font-variant-numeric: tabular-nums;
    grid-template-columns: 3rem 1fr auto 18rem;
  }

  .winner {
    background: hsla(170.5, 34.7%, 55.1%, 0.18);
  }
  .held {
    box-shadow: inset 0.4rem 0 0 var(--player-color);
  }
  .ends {
    opacity: 0.7;
    text-align: right;
  }
}

.spread {
  gap: 1rem;
  width: 100%;
  display: flex;
  align-items: center;
  flex-flow: column nowrap;

  .stat-strip-plot {
    --swarm-height: clamp(9rem, 18vh, 15rem);
  }
}

@media screen and (max-width: $tablet) {
  .stage {
    width: calc(100% - 1.6rem);
  }

  .stake {
    --clock-size: 4rem;

    justify-content: flex-start;

    p {
      font-size: 1.4rem;
    }
    .now {
      display: block;
      margin-left: 0;
    }
  }

  .options {
    gap: 0.6rem;
    grid-auto-flow: row;
    grid-template-columns: repeat(3, minmax(0, 1fr));

    &.even {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .option {
    padding: 0.5rem;
    font-size: 1.2rem;

    .option-flag {
      height: 2.2rem;
    }
  }

  .stage.revealed .chart {
    height: 34dvh;
    padding-top: 0.6rem;
  }

  .finishers {
    gap: 0.4rem;
  }

  .finishers li {
    row-gap: 0.2rem;
    padding-block: 0.4rem;
    grid-template-columns: 2.6rem 1fr auto;

    .ends {
      grid-column: 2 / -1;
      text-align: left;
    }
  }
}

@media #{$laptop-window}, #{$short-landscape} {
  .stage.revealed {
    display: grid;
    align-items: start;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);

    .chart {
      top: 0;
      position: sticky;
      padding-top: 0.6rem;
      height: 42dvh;
    }
    .spread {
      grid-column: 1 / -1;
    }
  }

  .finishers {
    gap: 0.4rem;
    padding-top: 0.6rem;

    li {
      grid-template-columns: 2.6rem 1fr auto auto;
    }
  }
}

@media (max-height: $short) {
  .stage.revealed .chart {
    height: 34dvh;
  }

  .stake {
    --clock-size: 3.2rem;
    --clock-seconds-size: 1.2rem;

    margin-bottom: 0.6rem;
    justify-content: center;

    p {
      font-size: 1.4rem;
    }
    .now {
      display: inline;
      margin-left: 0.6rem;
    }
  }

  .options,
  .options.even {
    gap: 0.6rem;
    grid-auto-flow: column;
    grid-template-columns: none;
  }

  .option {
    gap: 0.2rem 0.4rem;
    display: grid;
    padding: 0.5rem;
    font-size: 1.2rem;
    align-content: center;
    grid-template: 'flag change' auto 'name name' auto / 2.4rem 1fr;

    .option-flag {
      height: 1.6rem;
      grid-area: flag;
    }
    .name {
      grid-area: name;
    }
    .change {
      grid-area: change;
    }
  }

  .finishers li {
    row-gap: 0.2rem;
    padding-block: 0.3rem;
    grid-template-columns: 2.6rem 1fr auto;

    .ends {
      grid-column: 2 / -1;
      text-align: left;
    }
  }
}
</style>
