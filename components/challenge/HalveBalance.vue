<template>
  <div class="halve-balance" :style="{ '--tilt': `${tilt}deg`, '--share': `${percent}%` }">
    <div class="ends">
      <span class="end first">
        <strong>{{ percent }}%</strong> {{ sides[0] }}
      </span>
      <span class="end second">
        {{ sides[1] }} <strong>{{ 100 - percent }}%</strong>
      </span>
    </div>
    <div class="beam"><span class="weight" /></div>
    <span class="fulcrum" />
  </div>
</template>
<script lang="ts" setup>
import { clamp } from '~~/lib/number'

/** The split as a beam that leans towards the heavier side. */
const props = defineProps<{ share: number; sides: [string, string] }>()

const TILT_PER_SHARE = 24
const MAXIMUM_TILT = 5

const percent = computed(() => Math.round(props.share * 100))
const tilt = computed(() =>
  clamp((0.5 - props.share) * TILT_PER_SHARE, -MAXIMUM_TILT, MAXIMUM_TILT)
)
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;

.halve-balance {
  width: min(38rem, 100%);
  display: grid;
  gap: 0.4rem;
  justify-items: center;
}

.ends {
  width: 100%;
  display: flex;
  font-size: 1.3rem;
  align-items: baseline;
  justify-content: space-between;

  strong {
    font-size: 2rem;
    font-variant-numeric: tabular-nums;
  }
}

.beam {
  width: 100%;
  height: 1rem;
  margin-top: 2.2rem;
  overflow: hidden;
  border-radius: 0.5rem;
  background: var(--halve-second);
  transform: rotate(var(--tilt));
  transition: transform var(--motion-slow) var(--ease-smooth);
}

.weight {
  display: block;
  height: 100%;
  width: var(--share);
  background: var(--halve-first);
  border-right: 0.2rem solid milk();
  transition: width var(--motion-slow) var(--ease-smooth);
}

.fulcrum {
  width: 0;
  height: 0;
  border: 0.9rem solid transparent;
  border-top: 0;
  border-bottom: 1.2rem solid ink();
}
</style>
