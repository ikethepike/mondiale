<template>
  <div ref="mount" class="spectate-mount">
    <!-- `inert` is the central interaction kill: clicks, focus, tab order and
         round-start autofocus all die at this boundary, so mounted views need
         no per-view read-only discipline. Scrolling alone is handed back
         (lib/use-inert-scroll.ts). pointer-events is the belt for
         engines without inert support. -->
    <div class="mounted-view" inert>
      <component :is="view.component" :key="view.key" />
    </div>
    <!-- The veil stands OUTSIDE the inert subtree: inert removes content from
         the accessibility tree, and the one thing a screen reader must hear
         under hide-spoilers is why the stage is silent. Its backdrop blur
         also masks the shared map painting beneath the page. -->
    <div v-if="veiled" class="spoiler-veil" role="status">
      <p>Answers hidden until the table settles</p>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { ResolvedView } from '~/components/view/dispatch'
import { useInertScroll } from '~~/lib/use-inert-scroll'

defineProps<{ view: ResolvedView; veiled: boolean }>()

const mount = ref<HTMLElement>()
useInertScroll(mount)
</script>

<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;

.spectate-mount {
  position: absolute;
  inset: 0;
  touch-action: none;
  pointer-events: auto;
}

.mounted-view {
  --safe-bottom: calc(1rem + var(--booth-bar) + env(safe-area-inset-bottom, 0px));
  --bottom-clearance: var(--safe-bottom);
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.mounted-view :deep(.challenge-shell:has(> .briefing-card)) {
  padding-bottom: var(--bottom-clearance);
}

.spoiler-veil {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  backdrop-filter: blur(1.2rem);
  background: milk(0.55);

  p {
    margin: 0;
    padding: 1rem 1.6rem;
    border-radius: 1.2rem;
    background: milk(0.9);
    border: 0.1rem solid ink(0.15);
    font-size: 1.5rem;
  }
}
</style>
