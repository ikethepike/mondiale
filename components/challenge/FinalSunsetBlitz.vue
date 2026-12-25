<template>
  <div class="final-sunset-blitz">
    <!-- The night is compositor planes (SunsetVeil): dusk past the window, then
         sea, darkened land and the terminator's glow moving together; the base
         map is never written to mid-round. Lit countries paint on top. -->
    <SunsetVeil
      :field="field"
      :frame="challenge.frame"
      :sweep="sweep"
      :lit="litList"
      :next="nextUp"
      :settled="finished"
    />
    <div class="lost-names" aria-hidden="true">
      <span
        v-for="loss in losses"
        :key="loss.isoCode"
        class="lost-name"
        :style="{ left: `${loss.left}%`, top: `${loss.top}%` }"
        @animationend="forget(loss.isoCode)"
        >{{ loss.name }}</span
      >
    </div>
    <footer ref="consoleFooter" class="shell-footer">
      <NightConsole
        v-show="!finished"
        :lit="named.size"
        :quota="quota"
        :seconds-left="secondsLeft"
        :duration-seconds="durationSeconds"
        :feedback="feedback"
        :beads="beads"
      >
        <CountryGuessInput
          ref="guessInput"
          placeholder="Type a country before it goes dark…"
          :disabled="paused || !sweep || finished"
          :excluded="excluded"
          @guess="onGuess"
        />
        <template #actions>
          <button type="button" class="let-fall" :disabled="!sweep || finished" @click="finish">
            Let night fall
          </button>
        </template>
      </NightConsole>
    </footer>
  </div>
</template>
<script lang="ts" setup>
import NightConsole, { type LanternState } from '~/components/challenge/NightConsole.vue'
import SunsetVeil from '~/components/challenge/SunsetVeil.vue'
import CountryGuessInput from '~/components/country/CountryGuessInput.vue'
import { MICRO_COUNTRIES } from '~~/data/map.gen'
import { NIGHT_CHROME, setChromeTint } from '~~/lib/chrome-tint'
import { countryName } from '~~/lib/country'
import { useClientEvents } from '~~/lib/events/client-side'
import { labelAnchorFor } from '~~/lib/label-anchor'
import { sweepBounds } from '~~/lib/sunset-veil'
import { sunsetDuskCoordinate, sunsetSweep } from '~~/lib/sunset-window'
import { sunsetDarkCount, sunsetOutcome, sunsetQuota, sunsetSchedule } from '~~/lib/sunset-pace'
import { useFinalLight } from '~~/lib/use-seat-record'
import { useFlash } from '~~/lib/use-flash'
import { useFooterBerth } from '~~/lib/use-footer-berth'
import { useFinalStageClock } from '~~/lib/use-final-stage-clock'
import { finalQuestionSeconds } from '~~/lib/final-timing'
import { currentViewBox, useMapViewBox } from '~~/lib/use-map-viewbox'
import type { SunsetBlitzChallenge } from '~~/types/challenges/final-challenge.type'
import { isValidISOCode, type Country, type ISOCountryCode } from '~~/types/geography.types'

/**
 * The gauntlet finale. The camera frames the dealt window and the rest of the
 * world falls to dusk; then night takes the window east→west, one country per
 * turn of the schedule, and a correctly typed country "holds the light". The
 * run ends the moment it is decided — quota lit, or out of reach.
 */
const props = defineProps<{
  challenge: SunsetBlitzChallenge
  paused: boolean
  revealed: boolean
}>()

const emit = defineEmits<{
  finished: [named: ISOCountryCode[]]
}>()

const { gameStore, game, seatCursor } = useClientEvents()
const { light, refused } = useFinalLight()

const field = computed(() => props.challenge.countries)
const fieldSet = computed(() => new Set(field.value))
const schedule = computed(() =>
  sunsetSchedule(field.value.length, game.value?.difficulty ?? 'normal')
)
const durationSeconds = computed(
  () => finalQuestionSeconds(props.challenge, game.value?.difficulty ?? 'normal') ?? 0
)
const quota = computed(() => sunsetQuota(props.challenge))

// The frame is the subject: the default pad floor would push the field into
// the middle third of the screen
const WINDOW_FRAME_PAD = { scale: 0.06, floor: 12 }
const LOST_NAMES_SHOWN = 3

const guessInput = ref<InstanceType<typeof CountryGuessInput>>()
const named = ref(new Set((seatCursor.value?.lit ?? []).filter(isValidISOCode)))
const litList = computed(() => [...named.value])
const finished = ref(false)
const { feedback, flash } = useFlash()
const { toScreenPercent } = useMapViewBox()

// The dealt window stays visible above the console (and the keyboard); the
// sweep bounds lock against the berthed camera, so line and window agree
const consoleFooter = ref<HTMLElement>()
useFooterBerth(consoleFooter)

// The question's server clock: the schedule runs from its start, which the
// server placed after the camera's flight.
const { now, startsAt, secondsLeft, expired, stop } = useFinalStageClock(durationSeconds)
const elapsedSeconds = computed(() =>
  startsAt.value === undefined ? 0 : Math.max(0, (now.value - startsAt.value) / 1000)
)
// Undefined until the camera settles — the dusk line stays parked off-screen.
// The veil animates on the compositor's own timeline, so its start is the
// server clock's start translated onto `performance.now()` — never clamped to
// the lock, and re-translated when a dismissed card pulls the start in.
const sweep = shallowRef<{
  duskAt: (elapsedSeconds: number) => number
  startTime: number
  duration: number
}>()

// The field is sorted east→west and the schedule is too, so this one integer
// is the whole dark set
const darkCount = ref(0)
const isDark = (isoCode: ISOCountryCode) => {
  const index = field.value.indexOf(isoCode)
  return index >= 0 && index < darkCount.value
}
const standing = computed(() =>
  field.value.slice(darkCount.value).filter(isoCode => !named.value.has(isoCode))
)
const nextUp = computed(() => (sweep.value && !finished.value ? standing.value.slice(0, 2) : []))

const excluded = computed(() => [
  ...named.value,
  ...field.value.slice(0, darkCount.value).filter(isoCode => !named.value.has(isoCode)),
])

const beads = computed<LanternState[]>(() =>
  field.value.map((isoCode, index) =>
    named.value.has(isoCode)
      ? 'lit'
      : index < darkCount.value
        ? 'dark'
        : nextUp.value.includes(isoCode)
          ? 'next'
          : 'pending'
  )
)

const losses = ref<{ isoCode: ISOCountryCode; name: string; left: number; top: number }[]>([])
const lose = (isoCode: ISOCountryCode) => {
  const anchor = labelAnchorFor(isoCode)
  const screen = anchor && toScreenPercent(...anchor.point)
  if (!screen) return
  losses.value = [...losses.value, { isoCode, name: countryName(isoCode), ...screen }].slice(
    -LOST_NAMES_SHOWN
  )
}
const forget = (isoCode: ISOCountryCode) => {
  losses.value = losses.value.filter(loss => loss.isoCode !== isoCode)
}

// The bounds lock ONCE after the camera settles — a flight stalled by the HD
// tier's import once locked a world-wide frame, so the delay alone is not the
// signal: the camera must also hold still, and an unpolled camera is not still.
const SETTLE_DELAY_MS = 1500
let lastSeenBox: string | undefined

const lockSweep = (sinceStartMs: number) => {
  const vb = currentViewBox()
  const seen = vb?.w ? `${vb.x} ${vb.y} ${vb.w} ${vb.h}` : undefined
  const still = seen !== undefined && seen === lastSeenBox
  lastSeenBox = seen
  if (sinceStartMs < SETTLE_DELAY_MS || !still || !vb) return
  const start = Math.max(sweepBounds(vb).start, sunsetDuskCoordinate(field.value[0]!))
  sweep.value = {
    duskAt: sunsetSweep(field.value, schedule.value, start),
    startTime: veilStartTime(),
    duration: schedule.value.at(-1) ?? 0,
  }
  void nextTick(() => guessInput.value?.focus({ auto: true }))
}

const veilStartTime = () => performance.now() - (now.value - (startsAt.value ?? now.value))
watch(startsAt, () => {
  if (sweep.value) sweep.value = { ...sweep.value, startTime: veilStartTime() }
})

/** When this stage's scene opened, in server time — the camera's settle clock. */
let sceneOpenedAt: number | undefined

const settle = () => {
  if (finished.value) return false
  finished.value = true
  stop()
  // The standard highlight is the post-round "stayed lit" state on the base
  // map — stamped once, under the settled night, never per guess
  for (const isoCode of named.value) gameStore.map.highlighted.add(isoCode)
  document.body.classList.add('sunset-settled')
  // Only now: mid-sweep the body abutting the browser chrome is still day —
  // the rolling night is the veil's plane, never the bar
  setChromeTint(NIGHT_CHROME)
  return true
}
const finish = () => {
  if (!settle()) return
  emit('finished', [...named.value])
}

const settleIfDecided = () => {
  if (sunsetOutcome(named.value.size, standing.value.length, quota.value)) finish()
}

const tick = () => {
  if (sceneOpenedAt === undefined || finished.value) return
  if (!sweep.value) lockSweep(now.value - sceneOpenedAt)
  const dark = sunsetDarkCount(schedule.value, elapsedSeconds.value)
  if (dark !== darkCount.value) {
    for (const isoCode of field.value.slice(darkCount.value, dark)) {
      if (!named.value.has(isoCode)) lose(isoCode)
    }
    darkCount.value = dark
  }
  settleIfDecided()
}
watch(now, tick)
watch(expired, ran => {
  if (ran) finish()
})

const start = () => {
  if (sceneOpenedAt !== undefined || finished.value) return
  gameStore.map.frame = props.challenge.frame
  gameStore.map.framePad = WINDOW_FRAME_PAD
  gameStore.map.spotlight = [...field.value]
  document.body.classList.add('sunset-blitz')
  sceneOpenedAt = now.value
}

watch(refused, names => {
  for (const isoCode of names) {
    if (!isValidISOCode(isoCode) || !named.value.has(isoCode)) continue
    named.value.delete(isoCode)
    gameStore.map.highlighted.delete(isoCode)
    lose(isoCode)
    flash(`${countryName(isoCode)} went dark before your answer arrived.`)
  }
})

const onGuess = (country: Country) => {
  const { isoCode } = country
  if (!fieldSet.value.has(isoCode)) {
    return flash(`${countryName(country)} isn't in the last light.`)
  }
  if (named.value.has(isoCode)) return
  if (isDark(isoCode)) {
    return flash(`${countryName(country)} is already gone.`)
  }
  named.value.add(isoCode)
  light(isoCode)
  // A micro-nation's outline is sub-pixel at window framing, so the map's own
  // halo disc is the only "this one is lit" it can show
  if (isoCode in MICRO_COUNTRIES) gameStore.map.highlighted.add(isoCode)
  settleIfDecided()
}

watch(
  () => props.paused,
  paused => {
    if (!paused) start()
  },
  { immediate: true }
)
watch(
  () => seatCursor.value?.lit,
  lit => {
    for (const isoCode of (lit ?? []).filter(isValidISOCode)) named.value.add(isoCode)
  }
)
watch(
  () => props.revealed,
  revealed => {
    if (revealed) settle()
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  document.body.classList.remove('sunset-blitz')
  document.body.classList.remove('sunset-settled')
  setChromeTint()
})
</script>
<style lang="scss">
// The sweep holds still: no panning or zooming while the terminator runs —
// the dusk line, the darkened land and the framed window must stay in
// agreement
body.sunset-blitz .game-map {
  pointer-events: none;
}

// The run is over: page settles on City Nocturne's night. The base map's own
// fill transitions are cut so the post-round highlight lands in one paint
// under the settled veil instead of animating beneath it.
body.sunset-settled {
  background: var(--night-page);
  transition: background 1.4s var(--ease-smooth);

  // The night outranks the reveal's correct/incorrect wash: the veil covers
  // the land, but its feather and the sea gradient are still translucent at
  // the west edge while the settle push runs.
  .game-map path[data-id] {
    fill: var(--night-land) !important;
    stroke: var(--night-stroke) !important;
    transition: none;
  }
}
</style>
<style lang="scss" scoped>
// Scenic overlay per the challenge-shell contract: the veil stays
// pointer-inert; the console stands in a .shell-footer at the column's foot
// and inherits the shared berth + bottom clearance.
.final-sunset-blitz {
  inset: 0;
  display: flex;
  position: absolute;
  pointer-events: none;
  flex-flow: column nowrap;
  justify-content: flex-end;
}

// The night moves under the console every frame — a backdrop blur would
// re-run with it, so the glass goes near-opaque instead
.shell-footer :deep(.night-console) {
  backdrop-filter: none;
  background: hsla(216, 45%, 12%, 0.94);
}

.lost-names {
  inset: 0;
  position: absolute;
}

.lost-name {
  position: absolute;
  padding: 0.2rem 0.9rem;
  font-size: 1.4rem;
  font-weight: bold;
  white-space: nowrap;
  border-radius: 2rem;
  letter-spacing: 0.04em;
  color: hsla(216, 30%, 82%, 1);
  border: 0.1rem solid var(--night-cold);
  background: hsla(216, 50%, 7%, 0.85);
  animation: lost-name 2.6s var(--ease-smooth) both;
}

@keyframes lost-name {
  from {
    opacity: 0;
    transform: translate(-50%, -30%);
  }

  20%,
  70% {
    opacity: 1;
    transform: translate(-50%, -50%);
  }

  to {
    opacity: 0;
    transform: translate(-50%, -70%);
  }
}

.let-fall {
  border: none;
  cursor: pointer;
  padding: 0.2rem 0.8rem;
  font-size: 1.2rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: hsla(216, 30%, 70%, 0.85);
  background: none;
  font-family: inherit;

  &:hover:not(:disabled) {
    color: var(--night-amber);
  }

  &:disabled {
    cursor: default;
    opacity: 0.4;
  }
}
</style>
