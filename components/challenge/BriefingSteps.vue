<template>
  <ol class="briefing-steps" :class="{ recap, compact }" :style="{ '--steps': steps.length }">
    <li v-for="(step, index) in steps" :key="step.key" class="step" :style="{ '--i': index }">
      <figure v-if="!recap" class="demo" aria-hidden="true">
        <slot name="demo" :step="step" />
      </figure>
      <div class="step-text">
        <h3>
          <span class="step-index">{{ index + 1 }}</span>
          {{ step.title }}
        </h3>
        <p v-if="!recap">{{ step.body }}</p>
        <span v-if="step.terms" class="step-terms">{{ step.terms }}</span>
      </div>
    </li>
  </ol>
</template>
<script lang="ts" setup generic="Key extends string">
/** A rules card's numbered steps, each with its worked example; a recap keeps the titles and terms. */
defineProps<{
  steps: readonly { key: Key; title: string; body: string; terms?: string }[]
  recap?: boolean
  /** Phones drop the examples. */
  compact?: boolean
}>()
defineSlots<{ demo(props: { step: { key: Key } }): unknown }>()
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;
@use '~/assets/scss/rules/breakpoints' as *;

.briefing-steps {
  display: grid;
  grid-template-columns: repeat(var(--steps), minmax(0, 1fr));
  gap: 1.4rem;
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
  text-align: left;

  @media (max-width: $tablet), #{$short-landscape} {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.8rem;
  }

  &.recap {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.6rem;
  }
}

.step {
  display: grid;
  grid-template-rows: auto 1fr;
  gap: 0.8rem;
  padding: 1.2rem;
  border: 1px solid ink(0.14);
  border-radius: 12px;
  background: milk(0.6);
  animation: row-land var(--motion-base) var(--ease-out-expressive) backwards;
  animation-delay: calc(var(--i) * 90ms);

  @media (max-width: $tablet), #{$short-landscape} {
    grid-template-columns: 92px minmax(0, 1fr);
    grid-template-rows: auto;
    align-items: center;
    gap: 1.2rem;
    padding: 1rem;
  }

  .recap & {
    grid-template-columns: minmax(0, 1fr);
    padding: 0.8rem 1.2rem;
  }
}

.demo {
  display: grid;
  place-items: center;
  margin: 0;
  aspect-ratio: 2 / 1;

  :slotted(svg) {
    width: 100%;
    max-width: 200px;
    overflow: visible;
  }
}

.step-text {
  display: grid;
  gap: 0.4rem;
  align-content: start;

  h3 {
    display: flex;
    align-items: baseline;
    gap: 0.7rem;
    margin: 0;
    font-size: 16px;
    line-height: 1.25;
  }

  p {
    margin: 0;
    font-size: 14px;
    line-height: 1.4;
    opacity: 0.8;
  }
}

.step-index {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--dark-blue);
  color: milk();
  font-size: 12px;
}

.step-terms {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  opacity: 0.6;
}

.compact {
  @media (max-width: $tablet), #{$short-landscape} {
    .demo {
      display: none;
    }

    .step {
      grid-template-columns: minmax(0, 1fr);
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .step {
    animation: none;
  }
}
</style>
