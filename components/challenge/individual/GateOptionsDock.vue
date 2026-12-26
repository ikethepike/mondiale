<template>
  <Teleport v-if="footerReady" to="#gate-footer" :disabled="!isPhone">
    <slot />
  </Teleport>
</template>
<script lang="ts" setup>
import { useIsPhone } from '~~/lib/use-viewport'

/** A gate's answer cards: under the question on a wide screen, in the shell's
 *  footer on a phone. The variant declares `cardOptions` in dispatch.ts. */
const isPhone = useIsPhone()
const footerReady = ref(false)
onMounted(() => {
  footerReady.value = true
})
</script>
