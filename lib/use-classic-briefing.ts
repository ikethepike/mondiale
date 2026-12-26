import { computed, watch, type ComputedRef, type Ref } from 'vue'
import { CLASSIC_READY_EVENTS, type BriefedClassicChallenge } from '~~/lib/round-beats'
import { useAckOnce } from '~~/lib/use-ack-once'
import { useGameStore } from '~~/store/game.store'
import type { ClassicBriefingState } from '~~/types/challenges/group-modes.type'

// Watchers keep evaluating for a beat after the round advances past the mode.
const EMPTY_STATE: ClassicBriefingState = { ready: [], order: [] }

/**
 * A classic round's rules card, between the interstitial and the play: `brief`
 * is the interstitial's exit, and the round starts when the server closes the
 * briefing (the last ack, or the cap) — never on the click itself.
 */
export const useClassicBriefing = (
  round: {
    challenge: ComputedRef<BriefedClassicChallenge | undefined>
    showInterstitial: Ref<boolean>
    started: Ref<boolean>
  },
  hooks: {
    begin: () => void
    /** The booth's start; it began on mount, before the stamp existed. */
    beginWatching?: () => void
  }
) => {
  const gameStore = useGameStore()
  const state = computed(() => round.challenge.value?.state ?? EMPTY_STATE)
  const briefingOpen = computed(() => !!state.value.briefing)
  const briefing = computed(() => briefingOpen.value && !round.showInterstitial.value)
  const kind = round.challenge.value?._type
  const { sent: sentReady, send: sendReady } = useAckOnce(() => ({
    event: CLASSIC_READY_EVENTS[kind!],
  }))

  const startRound = () => {
    if (gameStore.watching) return hooks.beginWatching?.()
    if (!round.started.value) hooks.begin()
  }
  const brief = () => {
    round.showInterstitial.value = false
    if (!briefingOpen.value) startRound()
  }
  watch(briefingOpen, (open, was) => {
    if (was && !open && !round.showInterstitial.value) startRound()
  })

  return { state, briefingOpen, briefing, brief, sentReady, sendReady }
}
