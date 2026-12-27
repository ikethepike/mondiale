<template>
  <div v-if="challenge" class="unique-or-bust challenge-shell">
    <Interstitial
      v-if="showInterstitial"
      tone="info"
      kind="unique-or-bust"
      title="Only the lonely answer pays"
      :stakes="`One letter, ${challenge.categories.length} blanks, the whole world to pick from. An answer any rival also gives cancels to zero.`"
      @done="beginRound"
    />

    <ChallengePrompt>
      <template v-if="!finished">
        <!-- The letter stays sealed through the briefing: it drops for the
             whole table at once, when the clock starts. -->
        <h1 v-if="briefing" class="map-caption">Unique or Bust</h1>
        <h1 v-else class="map-caption headline-line">
          <span>The letter is</span>
          <UniqueLetterBadge :letter="challenge.letter" />
        </h1>
        <span v-if="!briefing" class="map-caption sub">{{ scopeLine }}</span>
      </template>
      <template v-else>
        <h1 class="map-caption">The board is in — duplicates cancel</h1>
        <span class="map-caption sub">{{ verdictLine }}</span>
      </template>
    </ChallengePrompt>

    <!-- The briefing: a rules card each player dismisses explicitly (The
         Despot's gate). No clock runs until the whole table is ready — or the
         server's reading cap forces it. -->
    <BriefingCard
      v-if="briefing"
      :participants="state.order"
      :ready="state.ready"
      cta="Pencils up"
      :sent="sentReady"
      @ready="sendReady"
    >
      <UniqueLetterBadge class="banner" letter="?" />
      <h2>{{ state.recap ? 'Same rules, new letter' : 'Unique or Bust' }}</h2>
      <ul class="briefing-points">
        <li>A letter drops when everyone's ready. Four blanks start with it: {{ boardLine }}.</li>
        <li>{{ scopeLine }}. A city's suburbs count toward its million.</li>
        <li>An answer only you hold pays. Shared answers cancel to zero.</li>
        <li v-if="!state.recap">
          You have {{ challenge.durationSeconds }} seconds. Near-enough spelling is fine, and you
          can change an answer until time is up or every sheet is full.
        </li>
        <li v-if="!state.recap">A word counts once — no repeating an answer across blanks.</li>
      </ul>
    </BriefingCard>

    <section v-else-if="writing" class="board">
      <ul class="answer-sheet">
        <li v-for="category in challenge.categories" :key="category">
          <button
            type="button"
            class="blank"
            :class="{ active: category === activeCategory, filled: isMineLocked(category) }"
            :aria-pressed="category === activeCategory"
            @click="writeIn(category)"
          >
            <StatTopicIcon class="blank-icon" v-bind="UNIQUE_CATEGORIES[category].icon" />
            <span class="blank-prompt">{{ UNIQUE_CATEGORIES[category].prompt }}</span>
            <!-- Rivals who have filled this blank — presence, never the word. -->
            <span class="blank-rivals">
              <PlayerPawn
                v-for="playerId in rivalsLocked(category)"
                :key="playerId"
                class="rival-pawn"
                :player="gameStore.game?.players[playerId]"
              />
            </span>
            <span v-if="category === activeCategory && typed" class="blank-answer writing">
              {{ typed }}
            </span>
            <CountryChip
              v-else-if="category === 'country' && pickCountry(category)"
              class="blank-answer"
              compact
              tag="span"
              :country="pickCountry(category)!"
              :name="ownPicks[category]!.name"
            />
            <span v-else-if="ownPicks[category]" class="blank-answer">
              <CountryFlag
                v-if="category !== 'river' && pickCountry(category)"
                class="blank-flag"
                :country="pickCountry(category)!"
                mode="background"
              />
              <span class="blank-word">{{ ownPicks[category]!.name }}</span>
            </span>
            <span v-else-if="isMineLocked(category)" class="blank-answer">Written</span>
            <span v-else class="blank-answer open">{{ challenge.letter }}…</span>
            <span v-if="isMineLocked(category) && category !== activeCategory" class="blank-change">
              Change
            </span>
          </button>
        </li>
      </ul>
    </section>

    <!-- Plain footer, no suggest-berth: the box is blind (no dropdown) — it
         only needs the keyboard lift. -->
    <footer v-if="writing">
      <div class="guess-box">
        <Transition name="caption">
          <p v-if="note" class="map-caption note" role="status">{{ note }}</p>
        </Transition>
        <ChallengeConsole
          class="console"
          :value="secondsOnClock"
          :total="challenge.durationSeconds"
        >
          <!-- Blind box: a recall round with a browsable dropdown is a menu. -->
          <SuggestInput
            v-show="activeCategory"
            ref="input"
            :options="[]"
            :suggest="false"
            :resolve="read"
            :placeholder="consolePrompt"
            @typed="onTyped"
            @pick="write"
            @miss="input?.select()"
          />
          <p v-if="!activeCategory" class="all-in">All in — tap an answer to change it</p>
        </ChallengeConsole>
      </div>
    </footer>

    <UniqueRevealGrid
      v-if="finished"
      class="reveal"
      :challenge="challenge"
      :players="gameStore.game?.players ?? {}"
      :player-id="gameStore.seatId"
    />
  </div>
</template>
<script lang="ts" setup>
import ChallengeConsole from '~/components/challenge/ChallengeConsole.vue'
import ChallengePrompt from '~/components/challenge/ChallengePrompt.vue'
import StatTopicIcon from '~/components/challenge/StatTopicIcon.vue'
import SuggestInput, { type SuggestOption } from '~/components/challenge/SuggestInput.vue'
import UniqueLetterBadge from '~/components/challenge/UniqueLetterBadge.vue'
import UniqueRevealGrid from '~/components/challenge/UniqueRevealGrid.vue'
import BriefingCard from '~/components/challenge/BriefingCard.vue'
import CountryChip from '~/components/country/CountryChip.vue'
import CountryFlag from '~/components/country/CountryFlag.vue'
import Interstitial from '~/components/feedback/Interstitial.vue'
import PlayerPawn from '~/components/player/PlayerPawn.vue'
import { isWorldBoard } from '~~/lib/board-regions'
import { getCountry } from '~~/lib/country'
import {
  UNIQUE_CATEGORIES,
  nextOpenCategory,
  readUniqueAnswer,
  uniqueEntryCountry,
  uniqueEntryForAnswer,
  uniqueKey,
  uniqueNameKey,
  uniqueRegisters,
  uniqueSmallerCities,
  type UniqueEntry,
  type UniqueReading,
  type UniqueRegisters,
} from '~~/lib/unique-or-bust'
import { listJoin } from '~~/lib/strings'
import { useDeadlineClock } from '~~/lib/use-deadline-clock'
import { useAckOnce } from '~~/lib/use-ack-once'
import { useGroupChallenge } from '~~/lib/useGroupChallenge'
import { boardLabel } from '~~/lib/variant'
import type { UniqueCategoryId, UniqueOrBustState } from '~~/types/challenges/group-modes.type'

const { challenge, showInterstitial, started, gameStore, update } = useGroupChallenge(
  'unique-or-bust-challenge'
)

// Total fallback: timers and watchers keep evaluating for a beat after the
// round advances past this mode, so the state must never dereference undefined.
const EMPTY_STATE: UniqueOrBustState = { ready: [], deadline: 0, order: [], locked: {} }
const state = computed(() => challenge.value?.state ?? EMPTY_STATE)
const finished = computed(() => !!state.value.finished)
const briefing = computed(
  () => !!state.value.briefing && !finished.value && !showInterstitial.value
)
const writing = computed(
  () => !!challenge.value && !state.value.briefing && !finished.value && !showInterstitial.value
)

// The server owns the one deadline — this only repaints it. The composable's
// begin() is deliberately not called: it would arm a second, local countdown
// off durationSeconds.
const { secondsOnClock } = useDeadlineClock(
  () => state.value.deadline,
  () => challenge.value?.durationSeconds
)

const beginRound = () => {
  showInterstitial.value = false
  started.value = true
}

const { sent: sentReady, send: sendReady } = useAckOnce(() => ({ event: 'unique-ready' }))

const boardLine = computed(() =>
  listJoin(
    (challenge.value?.categories ?? []).map(category =>
      UNIQUE_CATEGORIES[category].prompt.toLowerCase()
    )
  )
)

const scopeLine = computed(() => {
  const regions = gameStore.game?.regions ?? []
  return isWorldBoard(regions)
    ? 'Anywhere in the world counts'
    : `Anywhere in the world counts, not just ${boardLabel(regions)}`
})

const registers = shallowRef<UniqueRegisters>()
const smallerCities = shallowRef<ReadonlySet<string>>()
const loadRegisters = () =>
  Promise.all([uniqueRegisters(), uniqueSmallerCities()])
    .then(([built, smaller]) => {
      registers.value = built
      smallerCities.value = smaller
    })
    .catch(() => undefined)
void loadRegisters()

/** The seat's own words, client-side only — the wire carries presence. */
const ownPicks = ref<Partial<Record<UniqueCategoryId, UniqueEntry>>>({})
const myLocked = computed(() => state.value.locked[gameStore.seatId] ?? [])
const isMineLocked = (category: UniqueCategoryId) =>
  myLocked.value.includes(category) || !!ownPicks.value[category]
/** The server's locks plus picks still in flight, so focus never steps back
 *  onto a blank whose ack hasn't landed. */
const filled = computed(() => (challenge.value?.categories ?? []).filter(isMineLocked))

const pickCountry = (category: UniqueCategoryId) => {
  const isoCode = uniqueEntryCountry(ownPicks.value[category]?.id ?? '')
  return isoCode && getCountry(isoCode)
}

const rivalsLocked = (category: UniqueCategoryId) =>
  state.value.order.filter(
    playerId => playerId !== gameStore.seatId && state.value.locked[playerId]?.includes(category)
  )

// A reload finds the blanks written but not the words: ask for them back.
const roundIndex = (gameStore.game?.rounds.length ?? 0) - 1
if (!gameStore.watching && myLocked.value.length) {
  void update({ event: 'fetch-unique-sheet', round: roundIndex }).catch(() => false)
}
const heldSheet = computed(
  () => gameStore.game && gameStore.uniqueSheets[uniqueKey(gameStore.game.id, roundIndex)]
)
watch(
  [heldSheet, registers],
  ([sheet, built]) => {
    const active = challenge.value
    if (!sheet || !built || !active) return
    for (const category of active.categories) {
      const id = sheet.picks[category]
      if (!id || ownPicks.value[category]) continue
      const entry = uniqueEntryForAnswer(built, category, active.letter, id)
      if (entry) ownPicks.value = { ...ownPicks.value, [category]: entry }
    }
  },
  { immediate: true }
)

/** The blank being written; undefined once the sheet is full. */
const activeCategory = ref<UniqueCategoryId | undefined>(
  challenge.value?.categories.find(category => !isMineLocked(category))
)

const input = ref<InstanceType<typeof SuggestInput>>()
const typed = ref('')
const note = ref('')

const onTyped = (value: string) => {
  typed.value = value
  if (value) note.value = ''
}

const writeIn = (category: UniqueCategoryId) => {
  if (gameStore.watching) return
  activeCategory.value = category
  note.value = ''
  nextTick(() => input.value?.focus())
}

watch(
  writing,
  open => {
    if (open) nextTick(() => input.value?.focus({ auto: true }))
  },
  { immediate: true, flush: 'post' }
)

const consolePrompt = computed(() =>
  activeCategory.value
    ? `${UNIQUE_CATEGORIES[activeCategory.value].prompt} with ${challenge.value?.letter}…`
    : ''
)

const blankName = (category: UniqueCategoryId) => UNIQUE_CATEGORIES[category].label.toLowerCase()

/** Why a typed answer can't stand, in words that say what to do next. */
const refusal = (
  reading: Exclude<UniqueReading, { kind: 'answer' }>,
  category: UniqueCategoryId,
  answer: string
): string => {
  switch (reading.kind) {
    case 'wrong-letter':
      return `${reading.name} doesn't start with ${challenge.value?.letter}`
    case 'too-small':
      return `${answer} is under a million people`
    case 'filled':
      return `${reading.name} fits ${blankName(reading.category)} — tap that blank to change it`
    case 'unclear':
      return `Did you mean ${listJoin(reading.names.slice(0, 3), 'or')}?`
    case 'unknown':
      return `No ${blankName(category)} we know is called ${answer}`
  }
}

/** Where the last accepted answer belongs — not always the blank it was typed in. */
let landing: UniqueCategoryId | undefined

const read = (answer: string): SuggestOption | undefined => {
  const category = activeCategory.value
  if (!challenge.value || !category || finished.value) return undefined
  if (!registers.value) {
    note.value = 'Still loading the world — press enter again in a moment'
    void loadRegisters()
    return undefined
  }
  const reading = readUniqueAnswer({
    registers: registers.value,
    challenge: challenge.value,
    category,
    filled: filled.value,
    typed: answer,
    smallerCities: smallerCities.value,
  })
  if (reading.kind !== 'answer') {
    note.value = refusal(reading, category, answer.trim())
    return undefined
  }
  const reused = challenge.value.categories.find(
    slot =>
      slot !== reading.category &&
      uniqueNameKey(ownPicks.value[slot]?.name ?? '') === uniqueNameKey(reading.entry.name)
  )
  if (reused) {
    note.value = `${reading.entry.name} is already your ${blankName(reused)} — a word counts once`
    return undefined
  }
  landing = reading.category
  return { id: reading.entry.id, name: reading.entry.name }
}

// One at a time: a retried send must never land after the rewrite that replaced it.
let sending: Promise<unknown> = Promise.resolve()
const send = (category: UniqueCategoryId, entry: SuggestOption, previous?: UniqueEntry) => {
  sending = sending
    .then(() => update({ event: 'submit-unique-answer', category, id: entry.id }))
    .catch(() => false)
    .then(delivered => {
      if (delivered || ownPicks.value[category]?.id !== entry.id) return
      ownPicks.value = { ...ownPicks.value, [category]: previous }
      note.value = `${entry.name} didn't reach the table — write it again`
    })
}

const write = (entry: SuggestOption) => {
  const category = landing
  const from = activeCategory.value
  if (!challenge.value || !category || !from) return
  const previous = ownPicks.value[category]
  ownPicks.value = { ...ownPicks.value, [category]: entry }
  if (previous?.id !== entry.id) send(category, entry, previous)
  note.value = category === from ? '' : `${entry.name} — filed under ${blankName(category)}`

  activeCategory.value = nextOpenCategory(challenge.value.categories, filled.value, from)
  nextTick(() => input.value?.focus())
}

/** Own banked points, straight off the collision grid the server published. */
const verdictLine = computed(() => {
  const results = state.value.results ?? {}
  let banked = 0
  for (const cells of Object.values(results)) {
    for (const cell of cells) {
      if (cell.holders.includes(gameStore.seatId)) banked += cell.scored
    }
  }
  return `You banked ${banked} of ${challenge.value?.maximumPoints ?? 0} points`
})
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/breakpoints' as *;
@use '~/assets/scss/rules/ink' as *;

.headline-line {
  gap: 1rem;
  display: inline-flex;
  align-items: center;
}

.board {
  // The sheet stands on the console it is written from.
  display: flex;
  overflow-y: auto;
  padding: 1rem 0;
  align-items: center;
  flex-flow: column nowrap;
}

.answer-sheet {
  margin: auto 0 0;
  padding: 0;
  flex: none;
  overflow: hidden;
  list-style: none;
  border-radius: $cardRadius;
  background: milk(0.92);
  border: 0.1rem solid ink(0.2);
  width: min(42rem, calc(100vw - 3.2rem));

  li + li {
    border-top: 0.1rem solid $hairline;
  }
}

.blank {
  width: 100%;
  border: none;
  display: grid;
  cursor: pointer;
  text-align: left;
  background: none;
  align-items: center;
  font-family: inherit;
  color: var(--dark-blue);
  pointer-events: auto;
  gap: 0.2rem 1rem;
  padding: 0.9rem 1.4rem;
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-areas: 'icon prompt rivals' 'icon answer change';

  // The box is blind, so this row is the only thing telling you which
  // register your next word lands in.
  &.active {
    background: ink(0.07);
    box-shadow: inset 0.4rem 0 0 var(--dark-blue);

    .blank-icon {
      opacity: 1;
    }
  }
}

.blank-icon {
  grid-area: icon;
  width: 2.2rem;
  height: 2.2rem;
  opacity: 0.45;
}

.blank-prompt {
  grid-area: prompt;
  opacity: 0.7;
  font-size: 1.25rem;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.blank-answer {
  grid-area: answer;
  gap: 0.6rem;
  padding: 0;
  min-width: 0;
  display: flex;
  overflow: hidden;
  font-size: 2rem;
  font-weight: 600;
  line-height: 1.3;
  align-items: center;
  white-space: nowrap;
  text-overflow: ellipsis;

  &.open {
    opacity: 0.35;
    font-weight: 400;
  }

  &.writing {
    font-weight: 400;
  }

  :deep(.chip-name) {
    font-size: 2rem;
    font-weight: 600;
  }
}

.blank-word {
  overflow: hidden;
  text-overflow: ellipsis;
}

.blank-flag {
  flex: none;
  width: 2.4rem;
  height: 1.6rem;
  border-radius: 0.25rem;
}

.blank-change {
  grid-area: change;
  opacity: 0.65;
  font-size: 1.25rem;
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

.blank-rivals {
  grid-area: rivals;
  gap: 0.2rem;
  display: flex;
  min-height: 1.7rem;

  .rival-pawn {
    width: 1.3rem;
    height: 1.7rem;
  }
}

.note {
  margin: 0 auto 0.8rem;
  width: fit-content;
  font-size: 1.5rem;
  text-align: center;
  max-width: min(42rem, calc(100vw - 3.2rem));
}

.all-in {
  margin: 0;
  width: 100%;
  opacity: 0.75;
  font-size: 1.6rem;
  text-align: center;
}

.reveal {
  z-index: 2;
  margin: auto;
  overflow-y: auto;
  pointer-events: auto;
  max-height: calc(var(--viewport-height) - 16rem);
  max-width: min(76rem, calc(100% - 2.4rem));
}

// Under a keyboard or in a short window all four blanks still have to show.
@mixin compact-sheet {
  .answer-sheet {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));

    li + li {
      border-top: none;
    }

    li:nth-child(even) {
      border-left: 0.1rem solid $hairline;
    }

    li:nth-child(n + 3) {
      border-top: 0.1rem solid $hairline;
    }
  }

  .blank {
    padding: 0.5rem 1rem;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'prompt rivals' 'answer answer';
  }

  .blank-icon,
  .blank-change {
    display: none;
  }

  .blank-prompt {
    overflow: hidden;
    font-size: 1.1rem;
    white-space: nowrap;
    letter-spacing: 0.02em;
    text-overflow: ellipsis;
  }

  .blank-answer,
  .blank-answer :deep(.chip-name) {
    font-size: 1.7rem;
  }
}

@media screen and (max-height: $short) {
  @include compact-sheet;
}

:root.keyboard-up {
  @include compact-sheet;
}

@media screen and (max-width: $tablet) {
  .reveal {
    max-height: calc(var(--viewport-height) - 14rem);
  }
}
</style>
