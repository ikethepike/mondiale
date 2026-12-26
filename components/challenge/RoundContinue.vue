<template>
  <BrowseContinue v-if="hold !== undefined" :seconds-left="secondsOnClock" @continue="send" />
</template>
<script lang="ts" setup>
import BrowseContinue from '~/components/challenge/BrowseContinue.vue'
import { useClientEvents } from '~~/lib/events/client-side'
import { useAckOnce } from '~~/lib/use-ack-once'
import { useDeadlineClock } from '~~/lib/use-deadline-clock'

/** A browsable round reveal's Continue: absent until the server holds this seat on its verdict. */
const props = defineProps<{ subject: string }>()

const { gameStore, seatCursor, seatEcho } = useClientEvents()
const hold = computed(() =>
  !gameStore.watching &&
  seatCursor.value?.subject === props.subject &&
  seatCursor.value.step === 'round-verdict'
    ? seatCursor.value.holdUntil
    : undefined
)
const { secondsOnClock } = useDeadlineClock(hold)
const { send } = useAckOnce(() => ({ event: 'round-reveal-done', ...seatEcho(props.subject) }))
</script>
