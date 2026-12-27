<template>
  <div v-if="challenge" class="stat-detective challenge-shell">
    <Interstitial
      v-if="showInterstitial"
      tone="info"
      kind="stat-detective"
      title="Guess the country from its numbers"
      :stakes="`A clue lands every ${challenge.secondsPerClue} seconds, the vaguest first — buzz in early for more points. A wrong buzz locks you out for a moment.`"
      @done="begin"
    />

    <ChallengePrompt :hint="hint" :hint-tone="hintTone">
      <template v-if="!resolved">
        <h1 class="map-caption">Which country is this?</h1>
        <!-- Clue count and region share one row: stacked, three pills of
             header ate the room the clue ladder needs on a phone. -->
        <span class="clue-meta">
          <span class="map-caption sub">Clue {{ revealedCount }} of {{ totalClues }}</span>
          <span v-if="challenge.region" class="map-caption region-hint">
            {{ challenge.region }}
          </span>
        </span>
      </template>
      <template v-else>
        <h1 class="map-caption">It was {{ countryName(challenge.country) }}</h1>
        <span class="map-caption sub">Here it is among its neighbours</span>
      </template>
    </ChallengePrompt>

    <section
      v-if="!resolved"
      ref="clueStage"
      class="clue-stage"
      :class="{ 'fade-top': scrollableUp, 'fade-bottom': scrollableDown }"
      @scroll.passive="syncScrollEdges"
    >
      <TransitionGroup name="clue" tag="ul" class="clue-list">
        <StatCard
          v-for="clue in displayClues"
          :key="clue.accessorId"
          tag="li"
          class="clue-card"
          :label="clue.label"
          :topic="clue.topic"
          :accessor="clue.accessorId"
          :source-value="clue.amount"
          :style="{ '--depth': clue.depth }"
        >
          <strong class="clue-value">{{ clue.value }}</strong>
          <span v-if="clue.standing" class="clue-standing">{{ clue.standing }}</span>
          <StatStripPlot
            class="clue-strip"
            :accessor-id="clue.accessorId"
            :target="challenge.country"
            anonymous
          />
          <span v-if="clue.markers" class="clue-poles" aria-hidden="true">
            <span>{{ clue.markers.least }}</span>
            <span>{{ clue.markers.most }}</span>
          </span>
        </StatCard>
        <!-- The final clue: a photo from the country (capital or landmark),
             revealed once every stat has been shown. On phones it takes the
             top of the pile via CSS order — it IS the newest clue. -->
        <StatCard
          v-if="photoRevealed && challenge.photo"
          key="photo-clue"
          tag="li"
          class="clue-card photo-clue"
          label="A glimpse of the place"
          topic="photo"
          :attributions="photoSources"
          :style="{ '--depth': 0 }"
        >
          <div class="photo-clue-stage">
            <ZoomableImage :src="challenge.photo" alt="A place in the mystery country" />
          </div>
        </StatCard>
      </TransitionGroup>
    </section>

    <!-- Clues read above, the answer holds the bottom edge. No suggest-berth:
         the dropdown opens UPWARD over the clue stage (Empire's pattern), so
         the console needs only the keyboard lift. -->
    <footer v-if="!resolved">
      <div class="guess-box">
        <GuessTicker :entries="entries" :players="gameStore.game?.players ?? {}" />
        <!-- The console drains with the round clock; the "Clue N of M" caption
             carries the clue pacing. -->
        <ChallengeConsole class="console" :value="secondsLeft" :total="totalSeconds">
          <CountryGuessInput
            ref="guessInput"
            :disabled="submitted || !started || lockedOut"
            :placeholder="lockedOut ? 'Locked out…' : 'Buzz in — name it…'"
            @guess="onGuess"
            @miss="announce({ hint: 'No country by that name' })"
          />
        </ChallengeConsole>
      </div>
    </footer>
  </div>
</template>
<script lang="ts" setup>
import ChallengeConsole from '~/components/challenge/ChallengeConsole.vue'
import ChallengePrompt from '~/components/challenge/ChallengePrompt.vue'
import StatCard from '~/components/challenge/StatCard.vue'
import CountryGuessInput from '~/components/country/CountryGuessInput.vue'
import GuessTicker from '~/components/feedback/GuessTicker.vue'
import Interstitial from '~/components/feedback/Interstitial.vue'
import StatStripPlot from '~/components/feedback/StatStripPlot.vue'
import ZoomableImage from '~/components/challenge/ZoomableImage.vue'
import { BORDERS } from '~~/data/borders.gen'
import { datasetAttribution, dedupeAttributions } from '~~/lib/attribution'
import { accessorTopicLabel, getChallengeDetails } from '~~/lib/challenges'
import { countryName } from '~~/lib/country'
import { classicPlaySeconds, statDetectiveCluesShown } from '~~/lib/round-beats'
import { standingLine, worldStanding } from '~~/lib/stat-detective'
import { useGroupChallenge } from '~~/lib/useGroupChallenge'
import { useServerWindow } from '~~/lib/use-server-window'
import { LOCKOUT_SECONDS, useLockoutBeat } from '~~/lib/use-lockout-beat'
import { useScrollEdges } from '~~/lib/use-scroll-edges'
import { useIsPhone } from '~~/lib/use-viewport'
import { formatAmount } from '~~/lib/number'
import { getValueByAccessorID } from '~~/lib/values'
import type { Country, ISOCountryCode } from '~~/types/geography.types'
import type { GroupChallengeAccessorId } from '~~/types/challenges/group-challenge.type'

// Blank the world map — the numbers are the whole question
const {
  challenge,
  showInterstitial,
  started,
  submitted,
  begin: beginRound,
  hint,
  hintTone,
  announce,
  entries,
  submitOnce,
  currentRound,
  gameStore,
  boothAnswer,
} = useGroupChallenge('stat-detective-challenge')

// The ladder's edges. `v-if`'d behind the reveal, so the getter form matters —
// useScrollEdges re-attaches when the section arrives.
const clueStage = ref<HTMLElement>()
const { scrollableUp, scrollableDown, syncScrollEdges } = useScrollEdges(() => clueStage.value)

const resolved = ref(false)
const guessInput = ref<InstanceType<typeof CountryGuessInput>>()

const clueLabel = (accessorId: GroupChallengeAccessorId) => accessorTopicLabel(accessorId)

const revealedClues = computed(() => {
  const active = challenge.value
  if (!active) return []
  return active.clues.slice(0, revealedCount.value).map(accessorId => {
    const value = getValueByAccessorID(active.country, accessorId)
    const details = getChallengeDetails(accessorId)
    const standing = worldStanding(active.country, accessorId)
    return {
      accessorId,
      label: clueLabel(accessorId),
      topic: details?.topic,
      value: value ? formatAmount(value) : '—',
      // The figure itself rides along so the card's ⓘ credits the exact
      // vintage and whichever source won this country's fallback chain.
      amount: value,
      standing: standing && standingLine(accessorId, standing),
      markers: details?.markers,
    }
  })
})

/** The photo clue is a capital skyline or a landmark — only a path travels,
 *  so the ⓘ names both registries honestly. */
const photoSources = dedupeAttributions([
  ...datasetAttribution('capitals'),
  ...datasetAttribution('places'),
])

// The photo lands as one extra clue after every stat has shown.
const hasPhotoClue = computed(() => !!challenge.value?.photo)
const statClueCount = computed(() => challenge.value?.clues.length ?? 0)
const totalClues = computed(() => statClueCount.value + (hasPhotoClue.value ? 1 : 0))
const photoRevealed = computed(
  () => hasPhotoClue.value && revealedCount.value > statClueCount.value
)

// The whole round on one clock: the last clue lands one interval before zero,
// so the tail interval is the grace period the old timer chain gave.
// The ONE derivation (photo clue included) — the server's settle backstop
// budgets with the same number, so the window can never run a clue short.
const totalSeconds = computed(() => classicPlaySeconds(challenge.value) ?? 0)
// The round's server clock drives the countdown AND the clue pacing, so the
// drained bar, the seconds caption and the clue count can never drift apart.
const playWindow = useServerWindow(() => currentRound.value?.round.playStartsAt, totalSeconds)
const { secondsLeft } = playWindow
const revealedCount = computed(() => {
  const active = challenge.value
  if (!active || !started.value) return 0
  if (resolved.value) return Math.max(1, frozenCount.value)
  return statDetectiveCluesShown(active, playWindow.elapsedMs.value)
})
/** The clue count the round resolved on — a resolved round stops dripping. */
const frozenCount = ref(0)

// Phones read newest-first — a new clue lands on top of the pile and old
// ones are a calm scroll below, never a forced one (the old auto-scroll
// yanked the reader's place every clue interval). Desktop keeps the
// dealt-order grid. `depth` counts back from the newest for the dim ramp.
const isPhone = useIsPhone()
const displayClues = computed(() => {
  const clues = revealedClues.value.map((clue, index) => ({
    ...clue,
    depth: revealedClues.value.length - 1 - index,
  }))
  return isPhone.value ? clues.reverse() : clues
})

const { lockedOut, lockOut } = useLockoutBeat({ onEnd: () => guessInput.value?.focus() })

const submitRound = (guess: ISOCountryCode | undefined) => {
  submitOnce(guess ? [guess] : [])
}

/** Same resolution beat as the silhouette: land the answer as a PLACE. */
const resolve = (guess: ISOCountryCode | undefined) => {
  const active = challenge.value
  if (!active || resolved.value) return
  frozenCount.value = revealedCount.value
  resolved.value = true
  playWindow.stop()

  gameStore.map.solo = false
  gameStore.map.labels = true
  gameStore.map.reveal = active.country
  const neighbours = BORDERS[active.country] ?? []
  gameStore.map.focus = [active.country]
  gameStore.map.focusContext = neighbours
  gameStore.map.tints[active.country] = guess ? 'optimal' : 'stray'
  for (const neighbour of neighbours) {
    gameStore.map.tints[neighbour] = 'inefficient'
  }

  // Submit at the resolve — the reveal is pure display, and the server's
  // flip (the kind's reveal hold in ROUND_BEATS) ends the beat.
  submitRound(guess)
}

const begin = () => {
  beginRound()
  nextTick(() => guessInput.value?.focus({ auto: true }))
}

watch(
  () => playWindow.expired.value && started.value && !gameStore.watching,
  ran => {
    if (ran) resolve(undefined)
  }
)
watch(
  boothAnswer,
  answer => {
    if (answer) resolve(answer.submitted[0])
  },
  { immediate: true }
)

const onGuess = (country: Country) => {
  const active = challenge.value
  if (!active || submitted.value || resolved.value || lockedOut.value || !started.value) return

  if (country.isoCode === active.country) {
    resolve(country.isoCode)
    return
  }

  // No isoCode: a wrong buzz would name a candidate for the shared answer.
  announce({
    kind: 'locked',
    hint: `Not ${countryName(country)} — locked out for ${LOCKOUT_SECONDS} seconds`,
    tone: 'alert',
  })
  lockOut()
}
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/breakpoints' as *;
@use '~/assets/scss/rules/scroll-fade' as *;

.clue-meta {
  gap: 0.8rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
}

.clue-meta .region-hint {
  padding: 0.4rem 1.4rem;
  color: var(--soft-blue);
  font-weight: 600;
}

// The console hugs the bottom, so its suggestions open upward over the clue
// stage — same flip as the night console and the empire timebar.
.guess-box :deep(.suggestions) {
  top: auto;
  bottom: 100%;
  margin: 0 0 0.6rem;
}

// The shell owns the column's flex contract (it outranks a scoped `flex:`
// here); the stage declares only the scroller it wants to keep.
.clue-stage {
  display: flex;
  min-height: 0;
  overflow-y: auto;
  // Soft edges: clues slide under a fade instead of guillotining at the
  // scroller's bounds. Through the shared recipe rather than a mask of its own,
  // so the band now shows only where the ladder actually continues — held
  // always-on, a two-clue stage wore a dimmed last card for no reason.
  @include scroll-mask($top: 1.6rem, $bottom: 1.6rem);
}

// The ticker's empty line and the roomy footer paddings read as a dead band
// between the clues and the input — collapse them until content earns them.
.guess-box :deep(.guess-ticker) {
  min-height: 0;
}

footer {
  padding-top: 0.4rem;
}

.clue-list {
  gap: 1.2rem;
  padding: 0;
  display: grid;
  list-style: none;
  // Definite width + auto margins: a flex-item grid otherwise sizes to
  // max-content and overflows the viewport centred (clipping both edges);
  // auto margins centre it *safely* once the stage starts scrolling.
  width: 100%;
  margin: auto;
  max-width: 88rem;
  grid-template-columns: repeat(auto-fit, minmax(22rem, 26rem));
  justify-content: center;
}

// Card chrome lives in StatCard — only clue-specific sizing here.
.clue-card {
  .clue-value {
    font-size: 2.4rem;
  }
}

.clue-standing {
  font-size: 1.4rem;
  font-weight: 600;
  text-wrap: balance;
}

.clue-strip {
  --swarm-height: 5rem;
}

.clue-poles {
  gap: 1rem;
  width: 100%;
  display: flex;
  opacity: 0.65;
  font-size: 1.2rem;
  justify-content: space-between;

  > :last-child {
    text-align: right;
  }
}

.photo-clue .photo-clue-stage {
  flex: 1;
  width: 100%;
  min-height: 14rem;
}

@media screen and (min-width: above($tablet)) {
  .photo-clue :deep(.hint) {
    display: none;
  }
}

@media screen and (min-width: above($tablet)) and (max-height: $low) {
  .clue-list {
    gap: 0.8rem;
    padding: 0 1.6rem;
    max-width: 104rem;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .clue-card {
    gap: 0.2rem;
    padding: 0.8rem 1.2rem;

    .clue-value {
      font-size: 1.8rem;
    }
  }
  .clue-strip {
    --swarm-height: 3.2rem;
  }
  .photo-clue .photo-clue-stage {
    min-height: 10rem;
  }
}

@media screen and (min-width: $desktop) and (min-height: $tall) {
  .clue-list {
    gap: 1.6rem;
    max-width: 124rem;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .clue-card {
    gap: 1rem;
    padding: 2rem;

    .clue-value {
      font-size: 3.2rem;
    }
    :deep(.stat-label) {
      font-size: 1.6rem;
    }
  }
  .clue-standing {
    font-size: 1.8rem;
  }
  .clue-poles {
    font-size: 1.4rem;
  }
  .clue-strip {
    --swarm-height: 7rem;
  }
}

// Too short for two rows: the newest clue leads, as on a phone.
@media screen and (min-width: above($tablet)) and (max-height: $short) {
  .clue-card {
    order: var(--depth);
    padding: 0.6rem 1rem;

    .clue-value {
      font-size: 1.6rem;
    }
    :deep(.stat-label) {
      font-size: 1.1rem;
    }
  }
  .clue-standing {
    font-size: 1.2rem;
  }
  .clue-poles {
    display: none;
  }
  .clue-strip {
    --swarm-height: 2.4rem;
  }
  .photo-clue .photo-clue-stage {
    min-height: 8rem;
  }
  .photo-clue {
    order: -1;
  }
}

// New clues arrive with a settle
// Scoped under .clue-list so the entrance outranks the phone stack's
// depth-based opacity/transform (equal specificity would lose to it in
// source order and swallow the animation).
.clue-list .clue-enter-active {
  transition:
    opacity var(--motion-base) var(--ease-out-expressive),
    transform var(--motion-base) var(--ease-out-expressive);
}
.clue-list .clue-enter-from {
  opacity: 0;
  transform: translateY(1.4rem) scale(0.94);
}

@media screen and (max-width: $tablet) {
  // Compact single-column clue cards, newest on top (displayClues reverses
  // the order): reading older clues is a plain scroll downward — no sticky
  // pile, no snap, no forced scrolling.
  .clue-stage {
    padding-top: 1.2rem;
    // The view shell is pointer-events: none (map taps pass through); the
    // stack must opt back in or finger-scrolling falls through to the map.
    pointer-events: auto;
  }
  .clue-list {
    gap: 0.8rem;
    padding: 0 1.6rem;
    // Build from the top; desktop keeps the vertically-centred grid.
    margin: 0 auto;
    align-content: start;
  }
  // Older clues fade and shrink gently down the pile — depth counts back
  // from the newest card.
  .clue-card {
    padding: 1rem 1.2rem;
    background: var(--background-color);
    transform-origin: top center;
    opacity: calc(1 - min(var(--depth, 0) * 0.1, 0.45));
    // The standalone `scale` property, NOT transform: the TransitionGroup's
    // FLIP move writes an inline transform that would stomp a transform-based
    // scale — cards would pop to full size, then visibly shrink back.
    scale: calc(1 - min(var(--depth, 0) * 0.015, 0.08));
    transition:
      opacity var(--motion-slow) var(--ease-smooth),
      scale var(--motion-slow) var(--ease-smooth);

    .clue-value {
      font-size: 2rem;
    }
  }
  // The newest clue leads the pile, wherever it sits in DOM order.
  .photo-clue {
    order: -1;
    grid-column: 1 / -1;
  }
  // The finale goes full-bleed on phones — the 84vw plate deliberately
  // breaks past the card's border for the reveal-scale moment; only the
  // height compacts for the shorter viewport.
  .photo-clue .photo-clue-stage {
    flex: none;
    width: 84vw;
    height: min(34dvh, 30rem);
  }
}

@media screen and (max-width: $phone) {
  .clue-list {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
