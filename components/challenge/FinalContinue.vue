<template>
  <BrowseContinue
    :seconds-left="secondsOnClock"
    :waiting="sent"
    waiting-label="On your way…"
    @continue="send"
  />
</template>
<script lang="ts" setup>
import BrowseContinue from '~/components/challenge/BrowseContinue.vue'
import { useClientEvents } from '~~/lib/events/client-side'
import { useAckOnce } from '~~/lib/use-ack-once'
import { useDeadlineClock } from '~~/lib/use-deadline-clock'

/** A gauntlet verdict's Continue. Keyed on its subject: the ack latch is per verdict. */
const props = defineProps<{ subject: string }>()

const { seatCursor, seatEcho } = useClientEvents()
const { secondsOnClock } = useDeadlineClock(() => seatCursor.value?.holdUntil)
const { sent, send } = useAckOnce(() => ({
  event: 'final-reveal-done',
  ...seatEcho(props.subject),
}))
</script>
