<template>
  <div class="main-board">
    <Transition
      mode="out-in"
      :css="false"
      appear
      @before-enter="onBeforeEnter"
      @enter="onEnter"
      @leave="onLeave"
      @enter-cancelled="onEnterCancelled"
    >
      <component :is="activeView.component" v-if="activeView" :key="activeView.key" />
      <LoadingRoom v-else key="loading" />
    </Transition>

    <!-- Outside the view swap: a player reaching or clearing the gauntlet is
         announced to the room whatever anyone happens to be looking at. -->
    <Interstitial
      v-if="announcement"
      :kicker="announcement.kicker"
      :title="announcement.title"
      :stakes="announcement.stakes"
      :tone="announcement.tone"
      @done="dismiss"
    />

    <!-- The returning player's catch-up beat: the autopilot just released
         their seat. Same overlay home as every announcement; mounted here so
         it plays whatever view the reclaimed seat resolves to. -->
    <Interstitial
      v-else-if="gameStore.reclaim"
      kicker="Welcome back"
      title="Autopilot stood in"
      :stakes="reclaimStakes"
      tone="info"
      :hold-for="AUTOPILOT_RECLAIM_HOLD_MS / 1000"
      @done="gameStore.reclaim = undefined"
    />
  </div>
</template>
<script lang="ts" setup>
import Interstitial from '~/components/feedback/Interstitial.vue'
import LoadingRoom from '~/components/feedback/LoadingRoom.vue'
import { resolveSeatView, type ResolvedView } from '~/components/view/dispatch'
import ViewGameAlreadyStarted from '~/components/view/ViewGameAlreadyStarted.vue'
import ViewPlayerConfiguration from '~/components/view/ViewPlayerConfiguration.vue'
import ViewSpectate from '~/components/view/ViewSpectate.vue'
import ViewTutorial from '~/components/view/ViewTutorial.vue'
import ViewWaitingRoom from '~/components/view/ViewWaitingRoom.vue'
import { useClientEvents } from '~~/lib/events/client-side'
import { loadFlags } from '~~/lib/country'
import { useGameAnnouncements } from '~~/lib/use-game-announcements'
import { forgetRoom, rememberRoom } from '~~/lib/last-room'
import { isDrawnRoomName } from '~~/lib/room-name'
import { isSettledStep } from '~~/lib/seat-transitions'
import { useAppBadge } from '~~/lib/use-app-badge'
import { useJoinRoom } from '~~/lib/use-join-room'
import { usePageMeta } from '~~/lib/use-page-meta'
import { usePhaseTransition } from '~~/lib/phase-transitions'
import {
  observeLongTasks,
  playtestScope,
  readScreen,
  traceTransitionHooks,
  type TransitionTrace,
} from '~~/lib/playtest-probe'
import { AUTOPILOT_RECLAIM_HOLD_MS } from '~~/lib/round-beats'
import { useSeatRenderAck } from '~~/lib/use-seat-render-ack'
import { readServerNow, useServerNow } from '~~/lib/use-server-now'
import { useWakeLock } from '~~/lib/use-wake-lock'

// ROUTING READS `self`, NEVER `player`: `player` resolves to the booth's
// followed seat, so a latecomer watcher HAS a `player` while following — a
// routing branch on it would drop them into the raw cursor switch instead of
// the booth. `self` is the raw own record.
const { game, self, currentRound, gameStore } = useClientEvents()

// Warm the flag artifact the moment anyone lands in a room: chips, gates and
// the flag-palette sketch all read it, and starting the 1.3MB fetch here gives
// it the whole pre-round runway instead of a round's opening seconds.
if (import.meta.client) void loadFlags()

// Mounted here, above the view switch: inside a view it would remount on every
// view change, lose the previous map, and announce the same moment again.
const { announcement, dismiss } = useGameAnnouncements()

const reclaimStakes = computed(() => {
  const reclaim = gameStore.reclaim
  if (!reclaim?.rounds) return 'Your seat was held — nothing was missed'
  const rounds = reclaim.rounds === 1 ? 'one round' : `${reclaim.rounds} rounds`
  return `It played ${rounds} for you and banked ${reclaim.scored} points`
})

// The dispatch's ResolvedView IS the page's view shape — one home, no drift
type ActiveView = ResolvedView

const activeView = computed<ActiveView | undefined>(() => {
  // Terminal: the server refused the join and closed the socket. Checked first
  // — no later state can arrive to move us off this screen.
  if (gameStore.rejected) {
    return { component: ViewGameAlreadyStarted, kind: 'card', key: 'game-already-started' }
  }

  if (!game.value) return undefined

  // No player record in a started game: a watcher. Either admitted through
  // the spectator door, or ejected mid-watch (door closed) — the same dead
  // end a closed-door latecomer gets.
  if (game.value.started && !self.value) {
    return gameStore.isSpectator
      ? { component: ViewSpectate, kind: 'score', key: 'spectate' }
      : { component: ViewGameAlreadyStarted, kind: 'card', key: 'game-already-started' }
  }

  // Pre-start watcher: admitted through the door before the race — the
  // balcony. The else arm is the mid-wait ejection (host sealed the room):
  // record gone, same card a closed-door latecomer gets. A normal joining
  // player never lands here — their first snapshot carries their own record.
  if (!game.value.started && !self.value) {
    return gameStore.isWaitingSpectator
      ? { component: ViewWaitingRoom, kind: 'card', key: 'waiting-room' }
      : { component: ViewGameAlreadyStarted, kind: 'card', key: 'game-already-started' }
  }

  if (!self.value) return undefined

  if (!game.value.started) {
    return { component: ViewPlayerConfiguration, kind: 'lobby', key: 'lobby' }
  }

  const { cursor } = self.value
  if (cursor.step === 'tutorial') {
    return { component: ViewTutorial, kind: 'card', key: 'tutorial' }
  }

  // A finisher can flip to watching the ongoing race and back — the flag is
  // purely client-side, they already receive every broadcast. Checked BEFORE
  // the round guard: the booth must survive the between-rounds window where
  // `currentRound` is briefly empty (it used to blank the finisher's screen).
  if (cursor.step === 'victory' && gameStore.spectating) {
    return { component: ViewSpectate, kind: 'score', key: 'spectate' }
  }

  // Victory outlives the round that produced it: a winner who clears the
  // gauntlet on the LAST round has no `currentRound` to hang off, and the
  // guard below would blank their screen instead of showing the summary.
  // Same reason the booth is checked above — neither ending depends on a
  // live round. The mapping stays in the dispatch table; this only exempts
  // victory from the round guard.
  if (cursor.step === 'victory') return resolveSeatView(cursor)

  if (!currentRound.value?.round) return undefined

  return resolveSeatView(cursor, currentRound.value.round)
})

/** The view key whose enter transition has finished — what is really on screen. */
const mountedKey = ref<string>()

const { rendered } = useSeatRenderAck(
  () => self.value,
  () => mountedKey.value
)

// The persistent stage lives in the layout; the active view only aims it.
// Keyed on the KEY (snapshots rebuild the view object every evaluation), so
// the booth — whose own key never changes while it drives the stage — is
// never stomped by broadcast bursts. The server's landing beat (`arrive`) is
// a board step, so the stage stays up through the arrival flourish.
watch(
  () => activeView.value?.key,
  key => {
    // The booth writes the stage itself (ViewSpectate); every other key
    // means the board is on exactly when the presented view is the board.
    if (key === 'spectate') return
    gameStore.board.stageActive = key === 'board'
  },
  { immediate: true }
)

// Test instrumentation, armed by `?viewlog=1`: record every presented view
// swap so the e2e transition-grammar assertions can catch a wrong view that
// flashes too briefly for selector polling to ever see, and expose the probe
// the playtest driver's freeze detector polls.
const viewLogArmed = import.meta.client && 'viewlog' in useRoute().query
const transitionTrace: TransitionTrace = {}
if (viewLogArmed) {
  const { now, offset } = useServerNow()
  watch(
    activeView,
    view => {
      const log = (playtestScope().__viewLog ??= [])
      const key = view?.key ?? 'none'
      // Snapshots rebuild the resolved-view object every evaluation; only a
      // KEY change is a real swap (the Transition is keyed the same way).
      if (log[log.length - 1]?.key === key) return
      log.push({ key, at: readServerNow() })
    },
    { immediate: true }
  )
  playtestScope().__gameProbe = () => {
    const cursor = self.value?.cursor
    return {
      at: now.value,
      clockOffset: offset.value,
      playerId: self.value?.id,
      rev: game.value?.rev,
      cursor: cursor && { seq: cursor.seq, step: cursor.step, subject: cursor.subject },
      view: mountedKey.value,
      rendered: rendered.value && {
        seq: rendered.value.seq,
        step: rendered.value.step,
        subject: rendered.value.subject,
      },
      rounds: game.value?.rounds.length,
      position: self.value?.currentPosition,
      connected: gameStore.socket?.connected,
      transition: { ...transitionTrace },
      screen: readScreen(),
    }
  }
  observeLongTasks()
}

const phaseHooks = usePhaseTransition(() => activeView.value?.kind ?? 'card')
const tracedHooks = viewLogArmed ? traceTransitionHooks(phaseHooks, transitionTrace) : phaseHooks
const { onBeforeEnter, onLeave, onEnterCancelled } = tracedHooks
const onEnter = (el: Element, done: () => void) =>
  tracedHooks.onEnter(el, () => {
    done()
    mountedKey.value = activeView.value?.key
  })
watch(
  () => activeView.value?.key,
  () => {
    mountedKey.value = undefined
  }
)

const joinRoom = useJoinRoom()

const roomId = String(useRoute().params.roomId)
const roomName = isDrawnRoomName(roomId) ? roomId : 'A game'
usePageMeta({
  path: `/room/${encodeURIComponent(roomId)}`,
  title: roomName,
  shareTitle: "You're invited to a game of Mondiale",
  description: `${roomName} is waiting for you. Tap to take your seat: no account, nothing to download.`,
  card: 'invite',
  indexed: false,
})

const seatStep = computed(() => self.value?.cursor.step)
useWakeLock(() => !!game.value && !gameStore.rejected && seatStep.value !== 'victory')
useAppBadge(() => !!game.value?.started && !!seatStep.value && !isSettledStep(seatStep.value))
// The store still holds the previous room until this one's first snapshot lands.
const stepHere = computed(() => (game.value?.id === roomId ? seatStep.value : undefined))
watch([stepHere, () => gameStore.rejected], ([step, rejected]) => {
  if (rejected || step === 'victory' || step === 'kicked') forgetRoom(roomId)
  else if (step) rememberRoom(roomId)
})

onMounted(() => {
  // Ephemeral cross-room residue: a notice fired seconds before switching
  // rooms would resolve its name against the NEW game's players, and a
  // reclaim summary whose interstitial never finished would replay over a
  // fresh lobby. Entering a room starts clean.
  gameStore.board.notices = []
  gameStore.reclaim = undefined
  gameStore.rejected = false

  joinRoom()

  // Socket.IO drops a socket's room membership when it reconnects (a server
  // restart, network blip, laptop sleep). Without re-joining, the socket is
  // silently out of the game room and misses every broadcast — the classic
  // "one client stuck while the other advances" desync — and, since the join
  // is also what re-arms a live round's lost timers (rearmLiveRound), a
  // reconnect that skips it leaves the room wedged on whatever the dead
  // machine's timer owed. Listen at the SOCKET level: the manager's
  // 'reconnect' fires only for socket.io's automatic recovery, and a deploy
  // drain disconnects with 'io server disconnect', which the plugin recovers
  // from with a MANUAL socket.connect() that never emits it — that gap held
  // a room mid-result-beat for two minutes on the PR preview. 'connect'
  // fires on every successful connection; `join` is idempotent server-side
  // and the rearm sweep is debounced, so re-firing is always safe. The
  // initial join is the onMounted call above (the socket usually connected
  // before this page mounted).
  const socket = gameStore.socket
  socket?.on('connect', joinRoom)
  onUnmounted(() => {
    socket?.off('connect', joinRoom)
    // Watch intent must not leak into the next room this client opens
    gameStore.joinAsSpectator = false
  })
})
</script>
<style scoped>
.main-board {
  height: var(--viewport-height);
  max-width: 100%;
  overflow: hidden;
  position: relative;
  pointer-events: none;
}
</style>
