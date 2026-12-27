<template>
  <div class="layout" :class="[stepClass, { 'stage-active': gameStore.board.stageActive }]">
    <header v-if="diagnostics" id="diagnostic-bar">
      <div>
        <h3>Player</h3>
        <p>{{ player?.cursor.step }} · {{ player?.cursor.subject }}</p>
      </div>
      <div class="round">
        <h3>Round</h3>
        <p>{{ currentRound?.round }}</p>
      </div>
    </header>

    <!-- Mounted once here, above the view swap: the WebGL draw-in takes ~1s, and
         remounting it per view would restart the sweep mid-transition. -->
    <ContourBackdropGl v-if="showContours" class="contour-backdrop" />

    <LazyGameMap
      class="game-map"
      :highlighted="highlighted"
      :highlight-country="reveal"
      :status="
        gameStore.map.washHeld || currentFinalChallenge?._type === 'gatecrashers-challenge'
          ? undefined
          : gameStore.previewStatus
      "
      :solo="gameStore.map.solo"
      :landmass="gameStore.map.landmass"
      :labels="gameStore.map.labels"
      :country-labels="gameStore.map.countryLabels"
      :country-logos="gameStore.map.countryLogos"
      :country-logo-names="gameStore.map.countryLogoNames"
      :country-logo-ratios="gameStore.map.countryLogoRatios"
      :spotlight="gameStore.map.spotlight"
      :berth="gameStore.map.berth"
      :focus-countries="gameStore.map.focus"
      :focus-context="gameStore.map.focusContext"
      :tints="gameStore.map.tints"
      :feature="gameStore.map.feature"
      :frame="gameStore.map.frame"
      :frame-pad="gameStore.map.framePad"
      :inset="gameStore.map.inset"
      :sea-links="gameStore.map.seaLinks"
      :ringed="gameStore.map.ringed"
      :land-routes="gameStore.map.landRoutes"
      :hop-links="gameStore.map.hopLinks"
      :sea-glow="gameStore.map.seaGlow"
      :staggered="gameStore.map.staggered"
      :dimmed="gameStore.map.dimmed"
      :pulsing="gameStore.map.pulsing"
      :vanished="gameStore.map.vanished"
      :absorbed-by="gameStore.map.absorbedBy"
      :restoring="gameStore.map.restoring"
      :traced="gameStore.map.traced"
      :unselectable="unselectableCountries"
      :country-groupings="
        currentFinalChallenge?._type === 'region-challenge' && !reveal
          ? Object.values(COLOR_CODED_REGIONS)
          : gameStore.map.countryGroupings
      "
    />

    <MapPins v-if="gameStore.map.pin || gameStore.map.pinAnswer" />

    <!-- The persistent 3D stage: mounted once the game starts and alive until
         the room is left. Board steps cross-fade it in over the parked map
         (`stage-active`) instead of cold-starting a WebGL context per walk.
         DOM order is the stacking: over the map, under the view layer. -->
    <BoardStage v-if="game?.started" />

    <slot />

    <PlayerStatusPanel
      v-if="showStatusPanel"
      :players="allPlayers"
      :current-player-id="gameStore.seatId"
      :points="currentRound?.round.playerTurns"
      :board-length="game?.tiles.length"
      :round-number="currentRound?.number"
    />

    <CheerToast />

    <NoticeToast />

    <ReconnectToast />

    <RoundHistoryDrawer v-if="showStatusPanel && game" :game="game" />

    <div
      v-if="revealCountry && !gameStore.map.atlasMode"
      ref="revealCard"
      class="reveal-wrapper"
      :class="{ entered: revealEntered }"
    >
      <CountryPinwheel :country="revealCountry" class="flag-pinwheel" />
      <article class="pane tr decorator-bottom" :class="[gameStore.previewStatus]">
        <div class="pane-content">
          <!-- Phones take the 3:1 wide tile: it buys ~76px of card height,
               which is the difference between the card clearing the revealed
               country and sitting on it. Desktop has the room, so it keeps
               the flag's own proportions. -->
          <CountryTileFlag v-if="isPhone" class="flag" :country="revealCountry" />
          <CountryFlag v-else class="flag" :country="revealCountry" />
          <small>{{ primaryCoordinates(revealCountry) }}</small>
          <h3>{{ countryName(revealCountry) }}</h3>
          <p>{{ revealCountry.geography.capital.name }}</p>
          <small class="reveal-facts">
            {{ REGION_LABELS[revealCountry.region] }}
            <template v-if="revealPopulation"> · {{ revealPopulation }}</template>
          </small>
          <!-- The stat the question was actually about — the number is the lesson -->
          <p v-if="gameStore.map.revealStat" class="reveal-stat">
            <span class="stat-label">{{ gameStore.map.revealStat.label }}</span>
            <strong>{{ gameStore.map.revealStat.value }}</strong>
          </p>
        </div>
      </article>
    </div>
  </div>
</template>
<script lang="ts" setup>
import BoardStage from '~/components/board3d/BoardStage.client.vue'
import RoundHistoryDrawer from '~/components/board/RoundHistoryDrawer.vue'
import CheerToast from '~/components/feedback/CheerToast.vue'
import NoticeToast from '~/components/feedback/NoticeToast.vue'
import ReconnectToast from '~/components/feedback/ReconnectToast.vue'
import ContourBackdropGl from '~/components/map/ContourBackdropGl.client.vue'
import MapPins from '~/components/map/MapPins.vue'
import { COLOR_CODED_REGIONS } from '~~/lib/challenges/final-challenge'
import { useChromeTint } from '~~/lib/chrome-tint'
import { countryName, getCountry, primaryCoordinates } from '~~/lib/country'
import { useClientEvents } from '~~/lib/events/client-side'
import { excludedMicroNations } from '~~/lib/game-rules'
import { formatNumber } from '~~/lib/number'
import { BERTH_GAP_PX, claimMapBerth } from '~~/lib/map-berth'
import { REVEAL_CARD_BEAT_MS } from '~~/lib/motion'
import { keyboardInset, useIsPhone, useKeyboardInset } from '~~/lib/use-viewport'
import { REGION_LABELS } from '~~/lib/variant'
import type { ISOCountryCode } from '~~/types/geography.types'
import { BOARD_STEPS } from '~~/lib/seat-transitions'
import { seatViewFamily } from '~~/lib/seat-view'
const { player, game, currentRound, gameStore, currentFinalChallenge } = useClientEvents()

// Keeps --keyboard-inset live for every bottom-anchored console (night
// consoles, guess-box footers) and pins the fixed shell against the
// software keyboard's caret-chasing scroll.
useKeyboardInset()

// The layout is the sole theme-color writer — scenes only call the setter
// (lib/chrome-tint.ts), and Safari's bar joins the day or the night.
useHead({ meta: [{ name: 'theme-color', content: useChromeTint() }] })

const reveal = toRef(gameStore.map, 'reveal')

// Spectators (latecomers with no player record, or finishers watching the
// race) get their own class: `step-none` would hide the map.
const stepClass = computed(() => {
  if (gameStore.isSpectator || gameStore.spectating) return 'step-spectating'
  return player.value ? `step-${seatViewFamily(player.value.cursor)}` : 'step-none'
})

const revealCountry = computed(() => (reveal.value ? getCountry(reveal.value) : undefined))

// The game's benched micro-nations are unselectable on every view; the
// post-game atlas lifts the bench — there, clicks only inspect.
const unselectableCountries = computed(() =>
  !game.value || gameStore.map.atlasMode ? [] : excludedMicroNations(game.value)
)

// The reveal card floats bottom-left over the map; without a reservation the
// camera centres the country vertically and parks it behind the card. Claim
// the card's band so the subject lifts clear — phones only, where the card is
// a real share of the viewport. The claim rides the shared registry, so a
// mounted view's footer berth and this one can coexist.
const REVEAL_BERTH_KEY = 'reveal-card'
const revealCard = ref<HTMLElement>()
const isPhone = useIsPhone()
let revealObserver: ResizeObserver | undefined

const reserveRevealBerth = () => {
  const height = isPhone.value ? revealCard.value?.getBoundingClientRect().height : undefined
  claimMapBerth(
    gameStore,
    REVEAL_BERTH_KEY,
    height ? { bottom: Math.round(height) + BERTH_GAP_PX } : undefined
  )
}

// The card is v-if'd inside a long-lived layout, so the element arriving and
// leaving is the lifecycle — not mount/unmount.
watch([revealCard, isPhone], () => {
  revealObserver?.disconnect()
  reserveRevealBerth()
  if (!revealCard.value) return
  revealObserver = new ResizeObserver(reserveRevealBerth)
  revealObserver.observe(revealCard.value, { box: 'border-box' })
})

onBeforeUnmount(() => {
  revealObserver?.disconnect()
  claimMapBerth(gameStore, REVEAL_BERTH_KEY, undefined)
})

// The card's bottom clearance includes the keyboard inset, so entering while a
// round's keyboard is still dropping slid it in mid-screen and then snapped it down.
const revealEntered = ref(false)
watch(revealCard, card => {
  if (!card) revealEntered.value = false
})
watchEffect(onCleanup => {
  if (!revealCard.value || revealEntered.value || keyboardInset.value > 0) return
  const timer = setTimeout(() => (revealEntered.value = true), REVEAL_CARD_BEAT_MS)
  onCleanup(() => clearTimeout(timer))
})

const revealPopulation = computed(() => {
  const population = revealCountry.value?.people?.population
  if (!population) return undefined
  return `${formatNumber(population.amount)} people`
})

const highlighted = computed<ISOCountryCode[]>(() => {
  const output = [...gameStore.map.highlighted]

  if (!game.value) return output
  if (!player.value) return output
  if (game.value.difficulty !== 'easy') return output
  if (player.value.cursor.step !== 'round') return output

  const countries = gameStore.currentGroupChallengeForPlayer
  if (!countries) return output
  return [...countries, ...output]
})

const allPlayers = computed(() => Object.values(game.value?.players ?? {}))

// The contour backdrop covers the pre-join wait and the lobby; the world map
// takes over once the game starts. One instance spans both so the draw-in
// sweep plays exactly once. Spectators have no player record — without the
// explicit check, a missing seat would mount the lobby contours over their
// live map for the whole match.
const showContours = computed(() => {
  if (gameStore.isSpectator || gameStore.spectating) return false
  return !player.value || player.value.cursor.step === 'lobby'
})

// Show the "what's everyone doing" panel only while parked on the board
// (walking / turn done), where a player would otherwise wonder if the game
// froze while others are still busy. The scores and victory screens carry
// their own player lists, so the panel stays out of their way. Only with
// company (2+ players).
const showStatusPanel = computed(
  () =>
    allPlayers.value.length > 1 && !!player.value && BOARD_STEPS.includes(player.value.cursor.step)
)

const router = useRouter()

const diagnostics = ref(false)

onMounted(() => {
  diagnostics.value = !!router.currentRoute.value.query.diagnostics
})
</script>

<style lang="scss" scoped>
@use '~/assets/scss/rules/breakpoints' as *;

#diagnostic-bar {
  position: fixed;
  top: 0;
  left: 0;
  padding: 1rem;
  border-bottom: 1px solid #000;
  background: #fff;
  width: 100%;
  z-index: 2000;
}

.layout {
  max-width: 100%;
  overflow: hidden;
  position: relative;
}
// temp!
.phase-indicator {
  top: 0;
  color: #fff;
  z-index: 3000;
  position: absolute;
  mix-blend-mode: difference;
}

.map-pins {
  transition: opacity var(--motion-slow) var(--ease-smooth);
}

.game-map {
  top: 0;
  left: 0;
  width: 100%;
  // The 0.25s delay matches the phase-transition leave duration, so the map
  // rescales while the incoming view enters instead of fighting the outgoing one.
  transition:
    transform var(--motion-base) var(--ease-smooth) 0.25s,
    opacity var(--motion-slow) var(--ease-smooth);

  position: absolute;
  transform: scale(0.8);
  scrollbar-width: none;
  transform-origin: center;

  &::-webkit-scrollbar {
    display: none;
  }
}

// The WebGL contour canvas is a full-cover backdrop behind the views. Its
// draw-in sweep and dim-to-ambient fade are driven inside the component
// (a shader uniform), so there's no per-frame DOM cost here.
// Fixed, not absolute: an absolute backdrop takes the DOCUMENT's height, so on
// a long scrolling page (the sources list) the contours stretched to the full
// content and the pattern ballooned. Pinned to the viewport it keeps one scale
// however far the page runs, and scrolls under the content rather than with it.
.contour-backdrop {
  top: 0;
  left: 0;
  z-index: 0;
  width: 100%;
  height: 100dvh;
  position: fixed;
  pointer-events: none;
}

// Pre-join + lobby own the contour backdrop (see showContours). The world map
// still mounts and resolves its geometry so it's ready the instant the game
// starts — but it stays hidden until then so the two backdrops don't fight.
.step-none .game-map,
.step-lobby .game-map {
  opacity: 0;
}

.step-scores .game-map,
.step-round .game-map,
.step-gate .game-map,
.step-final .game-map,
.step-victory .game-map,
.step-spectating .game-map {
  transform: scale(1);
}

.step-scores .game-map {
  overflow: hidden;
}

// The stage rides hidden under every non-board view (visibility keeps the
// canvas from resize churn — never display:none) and cross-fades in over the
// map for board steps. The map fully yields: without the opacity drop it
// lingers, visibly shrinking, under the stage's own fade.
.board-stage {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    opacity var(--motion-slow) var(--ease-smooth),
    visibility 0s linear var(--motion-slow);
}

.stage-active {
  .board-stage {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
    transition: opacity var(--motion-slow) var(--ease-smooth);
  }

  .map-pins {
    opacity: 0;
  }

  .game-map {
    opacity: 0;
  }
}

@media (prefers-color-scheme: dark) {
}

.reveal-wrapper {
  left: 0;
  bottom: 0;
  width: 100%;
  z-index: 10;
  max-width: 34rem;
  overflow: hidden;
  position: absolute;
  visibility: hidden;
  padding: 0.3rem 0.3rem 0 0;
  border-top: 0.1rem solid #ccc;
  border-left: 0.1rem solid #ccc;
  border-top-right-radius: 1.9rem;
  &.entered {
    visibility: visible;
    // `backwards` so the card holds its off-screen start from the moment it is
    // painted — without it the first frames render at the resting position and
    // the entrance reads as a pop-in mid-screen.
    animation: slide-up-full var(--motion-slow) var(--ease-out-expressive) 1 backwards;
  }
  small {
    opacity: 0.7;
    display: block;
    text-align: center;
  }
  .reveal-facts {
    margin-top: 0.4rem;
  }
  .reveal-stat {
    gap: 1rem;
    display: flex;
    margin: 1.2rem 0 0;
    padding-top: 0.8rem;
    align-items: baseline;
    justify-content: space-between;
    border-top: 0.1rem dashed var(--text-color);
    .stat-label {
      opacity: 0.7;
      font-size: 1.3rem;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
  }
  .flag {
    margin-bottom: 2rem;
    border: 0.1rem solid var(--text-color);
  }
  // Desktop keeps the inline SVG flag; phones swap in the wide background tile.
  .flag:deep(svg) {
    display: block;
  }
}

// Compact reveal card on phones: bottom-left like desktop, slimmed down, no
// hairline frame around the pane's own border, clear of the home indicator.
@media screen and (max-width: $tablet) {
  .reveal-wrapper {
    border: none;
    max-width: min(26rem, calc(100% - 6rem));
    font-size: 0.95em;
    padding: 0 0 var(--bottom-clearance);
    .flag {
      margin-bottom: 1rem;
    }
    // The pane's decorator rule would sit right on the URL bar / home
    // indicator — let the card's edge read soft instead of ruled off.
    .pane {
      border-bottom: none;
    }
  }

  .flag-pinwheel {
    display: none;
  }
}

@media screen and (min-width: $tablet) {
  .flag-pinwheel {
    top: -50%;
    left: -50%;
    width: 200%;
    height: 200%;
    position: absolute;
    pointer-events: none;
    transition: opacity 0.6s;
    animation: rotate 3s linear infinite;
  }
}
</style>
