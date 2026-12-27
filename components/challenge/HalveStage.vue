<template>
  <div class="halve-stage">
    <svg
      v-if="scene"
      ref="svg"
      :viewBox="scene.frame.join(' ')"
      :class="{ interactive }"
      role="img"
      :aria-label="label"
      @touchstart="holdFling"
      @pointerdown="startDrag"
      @pointermove="drag"
      @pointerup="endDrag"
      @pointercancel="endDrag"
    >
      <path v-for="land in around" :key="land.code" class="around" :d="land.path" />
      <path v-for="land in counted" :key="land.code" class="counted" :d="land.path" />

      <g v-if="dots.length" :key="stat" class="dots">
        <circle
          v-for="(dot, index) in dots"
          :key="index"
          :cx="dot.x"
          :cy="dot.y"
          :r="dotRadius"
          :class="dot.side"
        />
      </g>

      <text
        v-for="name in labels"
        :key="name.text"
        class="name"
        :x="name.x"
        :y="name.y"
        :style="{ fontSize: `${labelSize}px` }"
      >
        {{ name.text }}
      </text>

      <line v-if="ghost" class="ghost" v-bind="through(ghost)" />
      <line v-if="ideal" class="ideal" v-bind="through(ideal)" />
      <template v-if="line">
        <line class="halo" v-bind="through(line)" />
        <line class="cut" v-bind="through(line)" />
        <template v-if="interactive">
          <circle
            v-for="(point, index) in line"
            :key="index"
            class="handle"
            :cx="point[0]"
            :cy="point[1]"
            :r="handleRadius"
          />
        </template>
      </template>
    </svg>
  </div>
</template>
<script lang="ts" setup>
import { countryName } from '~~/lib/country'
import { regionsIntersect, type MapBox } from '~~/lib/geo'
import { HALVE_LINE_MINIMUM, halveDots, type HalveScene, onFirstSide } from '~~/lib/halve'
import type { OutlinePoint } from '~~/lib/outline'
import type { HalveLine, HalveStat } from '~~/types/halve.types'
import type { ISOCountryCode } from '~~/types/geography.types'

/** Halve the World's map: the counted countries lit, and one line ruled across them. */
const props = defineProps<{
  scene?: HalveScene
  label: string
  interactive?: boolean
  /** The round's earlier line, left on the map. */
  ghost?: HalveLine
  /** The reveal's even split. */
  ideal?: HalveLine
  /** Reveal only: fills the map with this total, coloured by side. */
  stat?: HalveStat
  named?: boolean
}>()
const line = defineModel<HalveLine>()

const DOT_COUNT = 900
const RUN_ON = 4000

const svg = ref<SVGSVGElement>()
const atlas = shallowRef<{
  paths: Partial<Record<string, string>>
  regions: Partial<Record<string, MapBox[]>>
  anchorFor: typeof import('~~/lib/label-anchor').labelAnchorFor
}>()
onMounted(async () => {
  const [map, anchors] = await Promise.all([
    import('~~/data/map.gen'),
    import('~~/lib/label-anchor'),
  ])
  atlas.value = {
    paths: map.MAP_PATHS,
    regions: map.MAP_REGIONS as Partial<Record<string, MapBox[]>>,
    anchorFor: anchors.labelAnchorFor,
  }
})

const span = computed(() => Math.max(props.scene?.frame[2] ?? 0, props.scene?.frame[3] ?? 0))
const dotRadius = computed(() => span.value / 420)
const handleRadius = computed(() => span.value / 90)

const LABEL_PX = 11
const unitsPerPixel = ref(0)
const labelSize = computed(() => LABEL_PX * unitsPerPixel.value)
const measure = () => {
  unitsPerPixel.value = 1 / (svg.value?.getScreenCTM()?.a || Infinity)
}
const resized = import.meta.client ? new ResizeObserver(measure) : undefined
watch(svg, (element, previous) => {
  if (previous) resized?.unobserve(previous)
  if (element) resized?.observe(element)
})
onBeforeUnmount(() => resized?.disconnect())

const lands = computed(() => {
  const { scene } = props
  const active = atlas.value
  if (!scene || !active) return []
  const [x, y, width, height] = scene.frame
  // The letterbox shows whatever lies past the frame, so draw a frame's width beyond it.
  const seen: MapBox = [x - width, y - height, width * 3, height * 3]
  const inPlay = new Set<string>(scene.countries)
  return Object.entries(active.paths).flatMap(([code, path]) =>
    path && regionsIntersect(active.regions[code], seen)
      ? [{ code, path, counted: inPlay.has(code) }]
      : []
  )
})
const around = computed(() => lands.value.filter(land => !land.counted))
const counted = computed(() => lands.value.filter(land => land.counted))

const labels = computed(() => {
  const active = atlas.value
  if (!props.named || !props.scene || !active || !labelSize.value) return []
  return props.scene.countries.flatMap((isoCode: ISOCountryCode) => {
    const anchor = active.anchorFor(isoCode)
    const text = countryName(isoCode)
    if (!anchor || text.length * labelSize.value * 0.5 > anchor.radius * 3.2) return []
    return [{ text, x: anchor.point[0], y: anchor.point[1] }]
  })
})

const dots = computed(() => {
  const { scene, stat } = props
  if (!scene || !stat) return []
  const cut = line.value
  return halveDots(scene.fields[stat], DOT_COUNT, dotRadius.value * 2.1).map(({ x, y, from }) => ({
    x,
    y,
    side: !cut ? 'unsplit' : onFirstSide(cut, ...from) ? 'first' : 'second',
  }))
})

const through = ([a, b]: HalveLine) => {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  const dx = ((b[0] - a[0]) / length) * RUN_ON
  const dy = ((b[1] - a[1]) / length) * RUN_ON
  return { x1: a[0] - dx, y1: a[1] - dy, x2: b[0] + dx, y2: b[1] + dy }
}

const GRAB_PX = 28

const mapPoint = (event: PointerEvent): OutlinePoint | undefined => {
  const matrix = svg.value?.getScreenCTM()
  if (!matrix) return undefined
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
  return [Math.round(point.x * 100) / 100, Math.round(point.y * 100) / 100]
}
const distance = (a: OutlinePoint, b: OutlinePoint) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** The end that stays put while the other follows the pointer. */
let pivot: OutlinePoint | undefined

// A flicked stroke otherwise reads as a fling, and the browser eats the next tap to stop it.
const holdFling = (event: TouchEvent) => {
  if (props.interactive) event.preventDefault()
}

const startDrag = (event: PointerEvent) => {
  const point = mapPoint(event)
  if (!props.interactive || !point || !event.isPrimary) return
  svg.value?.setPointerCapture(event.pointerId)
  const reach = GRAB_PX / (svg.value?.getScreenCTM()?.a ?? 1)
  const grabbed = line.value?.findIndex(end => distance(end, point) <= reach) ?? -1
  pivot = grabbed >= 0 ? line.value![grabbed === 0 ? 1 : 0] : point
}

const drag = (event: PointerEvent) => {
  const point = mapPoint(event)
  if (!props.interactive || !pivot || !point) return
  if (distance(pivot, point) < Math.max(HALVE_LINE_MINIMUM, span.value * 0.03)) return
  line.value = [pivot, point]
}

const endDrag = () => {
  pivot = undefined
}
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;

.halve-stage {
  min-height: 0;

  svg {
    width: 100%;
    height: 100%;
    display: block;
    user-select: none;
    -webkit-user-select: none;

    &.interactive {
      cursor: crosshair;
      touch-action: none;
      pointer-events: auto;
    }
  }
}

path,
line,
circle {
  vector-effect: non-scaling-stroke;
}

.around {
  fill: ink(0.04);
}

.counted {
  fill: color-mix(in srgb, var(--soft-mint) 42%, var(--background-color));
  stroke: ink(0.3);
  stroke-width: 0.6px;
  stroke-linejoin: round;
}

.name {
  fill: ink(0.6);
  text-anchor: middle;
  dominant-baseline: middle;
  pointer-events: none;
}

.halo {
  stroke: milk(0.85);
  stroke-width: 7px;
}

.cut {
  stroke: ink();
  stroke-width: 3px;
}

.ghost {
  stroke: ink(0.35);
  stroke-width: 2px;
}

.ideal {
  stroke: ink(0.75);
  stroke-width: 2px;
  stroke-dasharray: 7 6;
}

.handle {
  fill: milk();
  stroke: ink();
  stroke-width: 3px;
}

.dots {
  animation: fade-in var(--motion-slow) var(--ease-smooth);
}

.first {
  fill: var(--halve-first);
}
.second {
  fill: var(--halve-second);
}
.unsplit {
  fill: ink(0.45);
}
</style>
