<template>
  <figure
    class="trend-race-chart"
    role="img"
    :aria-label="summary"
    :style="{ '--plot-height': `${plotHeight}px`, '--flag-scale': flagGap / FLAG_GAP_PX }"
  >
    <span class="year" aria-hidden="true">{{ Math.floor(year) }}</span>
    <div ref="plot" class="plot" aria-hidden="true">
      <span v-for="tick in ticks" :key="tick.value" class="y-tick" :style="{ top: `${tick.y}%` }">{{
        tick.label
      }}</span>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <line
          v-for="tick in ticks"
          :key="tick.value"
          class="gridline"
          :class="{ start: tick.value === 0 }"
          x1="0"
          :y1="tick.y"
          x2="100"
          :y2="tick.y"
        />
        <line
          v-if="heldFrom !== undefined"
          class="backed-at"
          :x1="heldFrom * 100"
          y1="0"
          :x2="heldFrom * 100"
          y2="100"
        />
        <polyline
          v-for="runner in drawn"
          :key="runner.isoCode"
          :points="runner.points"
          :class="runner.tone"
        />
      </svg>
      <span
        v-for="runner in tips"
        :key="runner.isoCode"
        class="tip"
        :class="runner.tone"
        :style="{ left: `${position * 100}%`, top: `${runner.y}%` }"
      />
      <span
        v-for="runner in tips"
        :key="`flag-${runner.isoCode}`"
        class="runner"
        :class="runner.tone"
        :style="{ left: `${position * 100}%`, top: `${runner.labelY}%` }"
      >
        <CountryFlag class="flag" :country="getCountry(runner.isoCode)" />
      </span>
    </div>
    <figcaption>
      <span>{{ challenge.windowStartYear }}</span>
      <span class="finish">{{ challenge.windowEndYear }}</span>
    </figcaption>
  </figure>
</template>
<script lang="ts" setup>
import CountryFlag from '~/components/country/CountryFlag.vue'
import { niceTicks } from '~~/lib/charts'
import { countryName, getCountry } from '~~/lib/country'
import { formatTrendChange, TREND_METRICS } from '~~/lib/trends'
import { TRENDS } from '~~/lib/trends-data'
import {
  trendRaceChange,
  trendRaceOrder,
  trendRacePosition,
  trendRaceReach,
  trendRaceTrail,
  trendRaceYear,
} from '~~/lib/trend-race'
import { readServerNow } from '~~/lib/use-server-now'
import type { TrendRaceChallenge } from '~~/types/challenges/group-modes.type'
import type { ISOCountryCode } from '~~/types/geography.types'

/** The Long Run's track: every runner's change since the start year, drawn up
 *  to the server's current moment, with its flag riding the tip. */
const props = defineProps<{
  challenge: TrendRaceChallenge
  startsAt?: number
  /** The race is over for this viewer: every line stands finished. */
  settled?: boolean
  held?: ISOCountryCode
  /** How far through the race the held runner was backed. */
  heldFrom?: number
}>()

/** Early wobble must not fill the frame as if it were the race. */
const MINIMUM_SPAN_SHARE = 0.2
const HEADROOM = 0.08
const FLAG_GAP_PX = 24
const SHORT_PLOT_PX = 120

const livePosition = ref(0)
const position = computed(() => (props.settled ? 1 : livePosition.value))
const year = computed(() => trendRaceYear(props.challenge, position.value))

let frame: number | undefined
const run = () => {
  livePosition.value =
    props.startsAt === undefined ? 0 : trendRacePosition(readServerNow() - props.startsAt)
  frame = props.settled ? undefined : requestAnimationFrame(run)
}
onMounted(run)
// The booth can turn from a finished seat to one still racing.
watch(
  () => props.settled,
  settled => {
    if (!settled && frame === undefined) run()
  }
)
onBeforeUnmount(() => frame !== undefined && cancelAnimationFrame(frame))

const plot = ref<HTMLElement>()
const plotHeight = ref(300)
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    if (entry) plotHeight.value = Math.max(1, entry.contentRect.height)
  })
  if (plot.value) observer.observe(plot.value)
})
onBeforeUnmount(() => observer?.disconnect())

const field = computed(() =>
  props.challenge.options.flatMap(isoCode => {
    const series = TRENDS[isoCode]?.[props.challenge.metric]
    return series ? [{ isoCode, series }] : []
  })
)
/** A squeezed track shrinks its flags rather than stacking them off the edge. */
const flagGap = computed(() => Math.min(FLAG_GAP_PX, plotHeight.value / field.value.length))
const finishSpan = computed(() => trendRaceReach(field.value, props.challenge))

const trails = computed(() =>
  field.value.map(({ isoCode, series }) => ({
    isoCode,
    trail: trendRaceTrail(series, props.challenge, year.value),
  }))
)

/** Everything drawn so far, never what is still to come. */
const domain = computed(() => {
  const changes = trails.value.flatMap(({ trail }) => trail.map(([, change]) => change))
  const floor = finishSpan.value * MINIMUM_SPAN_SHARE
  const risen = props.challenge.direction === 'risen'
  const min = Math.min(risen ? 0 : -floor, ...changes)
  const max = Math.max(risen ? floor : 0, ...changes)
  const pad = (max - min) * HEADROOM
  return { min: min - pad, max: max + pad }
})

const toX = (pointYear: number) => {
  const { windowStartYear, windowEndYear } = props.challenge
  return ((pointYear - windowStartYear) / (windowEndYear - windowStartYear)) * 100
}
const toY = (change: number) => {
  const { min, max } = domain.value
  return ((max - change) / (max - min)) * 100
}

const winner = computed(() => (props.settled ? props.challenge.standings[0] : undefined))
const toneOf = (isoCode: ISOCountryCode) => ({
  held: isoCode === props.held,
  winner: isoCode === winner.value,
})
const isLit = (isoCode: ISOCountryCode) => isoCode === props.held || isoCode === winner.value

const drawn = computed(() =>
  trails.value
    .map(({ isoCode, trail }) => ({
      isoCode,
      tone: toneOf(isoCode),
      points: trail.map(([at, change]) => `${toX(at)},${toY(change)}`).join(' '),
    }))
    .sort((a, b) => Number(isLit(a.isoCode)) - Number(isLit(b.isoCode)))
)

const tips = computed(() => {
  const gap = (flagGap.value / plotHeight.value) * 100
  const stacked = trails.value
    .map(({ isoCode, trail }) => ({
      isoCode,
      tone: toneOf(isoCode),
      y: toY(trail[trail.length - 1][1]),
      labelY: 0,
    }))
    .sort((a, b) => a.y - b.y)
  let floor = -Infinity
  for (const tip of stacked) {
    tip.labelY = Math.max(tip.y, floor + gap)
    floor = tip.labelY
  }
  // Pushed off the bottom, the stack slides back up as one.
  let ceiling = 100
  for (const tip of [...stacked].reverse()) {
    tip.labelY = Math.min(tip.labelY, ceiling)
    ceiling = tip.labelY - gap
  }
  return stacked
})

const ticks = computed(() => {
  const { min, max } = domain.value
  return niceTicks(min, max, plotHeight.value < SHORT_PLOT_PX ? 2 : 4).map(value => ({
    value,
    y: toY(value),
    label:
      value === 0 ? '0' : formatTrendChange(value, props.challenge.metric, max - min).split(' ')[0],
  }))
})

const summary = computed(() => {
  const { metric, windowStartYear, windowEndYear, direction } = props.challenge
  const label = `Change in ${TREND_METRICS[metric].label} since ${windowStartYear}`
  if (!props.settled) return `${label}, drawing towards ${windowEndYear}`
  const finish = trendRaceOrder(
    field.value.map(({ isoCode, series }) => ({
      isoCode,
      change: trendRaceChange(series, props.challenge, windowEndYear),
    })),
    direction
  )
  return `${label} to ${windowEndYear}: ${finish
    .map(({ isoCode, change }) => `${countryName(isoCode)} ${formatTrendChange(change, metric)}`)
    .join(', ')}`
})
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;
@use '~/assets/scss/rules/breakpoints' as *;

.trend-race-chart {
  margin: 0;
  width: 100%;
  display: flex;
  position: relative;
  color: var(--dark-blue);
  flex-flow: column nowrap;
  padding: 0 5rem 0 4.8rem;
}

.plot {
  flex: 1;
  min-height: 0;
  position: relative;
}

.year {
  inset: 0;
  display: grid;
  position: absolute;
  place-items: center;
  font-weight: bold;
  color: ink(0.09);
  pointer-events: none;
  font-size: min(clamp(8rem, 22vmin, 20rem), calc(var(--plot-height) * 0.6));
  font-variant-numeric: tabular-nums;
}

svg {
  width: 100%;
  height: 100%;
  display: block;
  position: absolute;
  overflow: visible;
}

polyline {
  fill: none;
  stroke: ink(0.38);
  stroke-width: 2px;
  stroke-linecap: round;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;

  &.held {
    stroke-width: 5px;
    stroke: var(--player-color, var(--dark-blue));
  }
  &.winner {
    stroke-width: 5px;
    stroke: hsl(170.5, 34.7%, 45%);
  }
}

.gridline,
.backed-at {
  stroke-width: 1px;
  stroke: ink(0.12);
  vector-effect: non-scaling-stroke;

  &.start {
    stroke: ink(0.4);
  }
}

.backed-at {
  stroke: ink(0.45);
  stroke-dasharray: 4 4;
}

.y-tick {
  left: -0.8rem;
  position: absolute;
  font-size: 1.2rem;
  color: ink(0.6);
  white-space: nowrap;
  transform: translate(-100%, -50%);
  font-variant-numeric: tabular-nums;
}

.tip {
  width: 0.8rem;
  height: 0.8rem;
  position: absolute;
  border-radius: 50%;
  background: var(--dark-blue);
  transform: translate(-50%, -50%);
}

.runner {
  z-index: 1;
  display: flex;
  position: absolute;
  margin-left: 1rem;
  transform: translateY(-50%);

  .flag {
    width: calc(3rem * var(--flag-scale));
    height: calc(2rem * var(--flag-scale));
    box-shadow: 0 0 0 0.1rem ink(0.3);
  }

  &.held,
  &.winner {
    z-index: 2;
  }
  &.held .flag {
    box-shadow: 0 0 0 0.3rem var(--player-color, var(--dark-blue));
  }
  &.winner .flag {
    box-shadow: 0 0 0 0.3rem hsl(170.5, 34.7%, 45%);
  }
}

figcaption {
  display: flex;
  font-size: 1.3rem;
  padding-top: 0.6rem;
  justify-content: space-between;
  font-variant-numeric: tabular-nums;

  .finish {
    font-weight: bold;
  }
}

@media screen and (max-width: $tablet) {
  .trend-race-chart {
    padding: 0 4.4rem 0 4rem;
  }

  .runner .flag {
    width: calc(2.6rem * var(--flag-scale));
    height: calc(1.7rem * var(--flag-scale));
  }
}
</style>
