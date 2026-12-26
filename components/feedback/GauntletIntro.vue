<template>
  <div v-if="!watching" ref="root" class="intro-overlay gauntlet-card gauntlet-intro" @click="skip">
    <div class="beam left" aria-hidden="true" />
    <div class="beam right" aria-hidden="true" />
    <div class="content">
      <span data-intro class="kicker">The Final Gauntlet</span>
      <h1 data-intro>
        {{ questions }} {{ questions === 1 ? 'question' : 'questions' }} between you and victory
      </h1>
      <hr data-intro />
      <p data-intro class="stakes">
        <span class="hearts" aria-label="lives">
          <span v-for="index in lives" :key="index" class="heart">♥</span>
        </span>
        A miss costs a life and moves you on. You can afford {{ lives }}: miss once more and you're
        back in the race. The last question must be answered right.
      </p>
      <small data-intro class="skip-hint">Tap to continue</small>
    </div>
  </div>
</template>
<script lang="ts" setup>
import { gsap } from 'gsap'
import { useGameStore } from '~~/store/game.store'
import { EASE } from '~~/lib/motion'
import { useIntroBeat } from '~~/lib/use-intro-beat'

/**
 * The gauntlet's opening beat: two premiere spotlights rise from behind the
 * title and swing outward while the copy settles. Players see this every run,
 * so it's one sweep and a hold — no loops. Reduced motion gets static
 * crossed beams and a plain fade.
 */
defineProps<{ questions: number; lives: number }>()

const emit = defineEmits<{ done: [] }>()

// Watch mode: the booth's inert wrapper makes a tap-held overlay unskippable —
// skip the beat and fire done immediately (same contract as Interstitial).
const gameStore = useGameStore()
const watching = computed(() => gameStore.watching)
if (watching.value) onMounted(() => emit('done'))

const root = ref<HTMLElement>()
const { skip } = useIntroBeat(
  root,
  {
    pieceSelector: '[data-intro]',
    holdFor: () => 2.8,
    // The spotlights lead, so the copy settles a beat later than usual.
    piecesAt: '<0.4',
    decorate: (timeline, shell) => {
      const left = shell.querySelector('.beam.left')
      const right = shell.querySelector('.beam.right')
      // The spotlights rise crossed behind the title, then swing outward
      timeline.fromTo(
        [left, right],
        { opacity: 0, y: 160 },
        { opacity: 1, y: 0, duration: 0.7, ease: EASE.enter },
        '<0.1'
      )
      timeline.fromTo(
        left,
        { rotation: 20 },
        { rotation: -16, duration: 2.4, ease: EASE.cross },
        '<'
      )
      timeline.fromTo(
        right,
        { rotation: -20 },
        { rotation: 16, duration: 2.4, ease: EASE.cross },
        '<'
      )
    },
    reducedMotionHoldMs: 4000,
    onReducedMotion: shell => {
      gsap.set([shell.querySelector('.beam.left'), shell.querySelector('.beam.right')], {
        opacity: 0.5,
      })
      gsap.set(shell.querySelectorAll('[data-intro]'), { opacity: 1 })
    },
  },
  () => emit('done')
)
</script>
<style lang="scss" scoped>
// Shell geometry comes from templates/_intro-overlay.scss
.gauntlet-intro {
  overflow: hidden;
}

.beam {
  left: 50%;
  bottom: -12vh;
  width: 16rem;
  height: 130vh;
  opacity: 0;
  position: absolute;
  pointer-events: none;
  transform-origin: bottom center;
  clip-path: polygon(42% 100%, 58% 100%, 100% 0%, 0% 0%);
  background: linear-gradient(
    to top,
    hsla(45, 96%, 76%, 0.22),
    hsla(45, 96%, 76%, 0.1) 45%,
    transparent 92%
  );
  filter: blur(4px);
}

.beam.left {
  margin-left: -22rem;
}

.beam.right {
  margin-left: 6rem;
}
</style>
