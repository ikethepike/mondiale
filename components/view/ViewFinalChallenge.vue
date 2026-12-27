<template>
  <div class="view-final-challenge challenge-shell">
    <!-- Never without a gauntlet: a reload during the knockout hold mounts
         with empty moves and no latch, and the intro read "0 questions,
         0 lives" for the rest of the beat. -->
    <GauntletIntro
      v-if="opening === 'intro' && gauntlet"
      :questions="totalChallengeCount"
      :lives="livesRemaining"
      @done="opening = 'card'"
    />
    <FinalQuestionCard
      v-if="opening === 'card' && currentFinalChallenge"
      :key="questionSubject"
      :challenge="currentFinalChallenge"
      :kicker="cardKicker"
      :ends-at="openingEndsAt"
      @done="opening = undefined"
    />
    <ChallengePrompt
      ref="promptHost"
      :attributions="promptSources"
      :hint="armedTap ? 'Press again to confirm' : undefined"
    >
      <!-- Lives share the corner row with the provenance ⓘ, on the counter's
           line — and stay bright under the verdict: the breaking heart IS
           part of the verdict's story. Spends are optimistic (the payload
           holds pre-answer lives through the reveal), matching livesLine. -->
      <template #corner>
        <ChallengeTimerRadial
          v-if="showsAnswerClock"
          class="corner-clock"
          :value="answerSecondsLeft"
          :total="answerSeconds"
        />
        <span
          v-if="initialLives && !opening"
          class="hearts map-caption"
          :aria-label="`${displayedLives} of ${initialLives} lives left`"
        >
          <span
            v-for="index in initialLives"
            :key="index"
            class="heart"
            :class="{ spent: index > displayedLives, breaking: index === lostHeart }"
            >♥</span
          >
        </span>
      </template>
      <Transition name="caption" mode="out-in">
        <div v-if="!opening" :key="questionSubject" class="prompt" :class="{ dimmed: status }">
          <span class="counter map-caption" :class="{ night: isNocturne }"
            >{{ currentChallengeCount }}/{{ totalChallengeCount }}</span
          >
          <OrganizationLogo
            v-if="currentFinalChallenge?._type === 'gatecrashers-challenge'"
            :organization="currentFinalChallenge.organization"
          />
          <!-- Instruments have no emblem to show, so the question wears its
               family's seal -->
          <TreatySeal
            v-if="currentFinalChallenge?._type === 'treaty-challenge'"
            compact
            :treaty="currentFinalChallenge.treaty"
          />
          <h2 class="map-caption" :class="{ night: isNocturne }">
            {{ details?.question }}
            <!-- The club/instrument the question names, in plain words. A
                 prompt may be the first time a player has heard of it. -->
            <SourceInfo
              v-if="subjectDefinition"
              icon="question"
              class="subject-definition"
              :label="subjectDefinition.label"
              :definition="subjectDefinition.definition"
            />
          </h2>
          <span v-if="progressLine" class="progress map-caption" aria-live="polite">{{
            progressLine
          }}</span>
          <!-- The live beat's endonym rides the top of a staggered card deck —
               the fanned cards behind it are the endonyms still to come -->
          <Transition name="caption" mode="out-in">
            <span v-if="currentEndonym" :key="currentEndonym" class="endonym-deck">
              <span
                v-for="layer in endonymCardsBehind"
                :key="layer"
                class="deck-card map-caption"
                :style="{ '--layer': layer }"
                aria-hidden="true"
              />
              <span class="endonym-word map-caption">“{{ currentEndonym }}”</span>
            </span>
          </Transition>
          <!-- The country of birth rides the same deck; its flag is the
               prompt, so the question needs no country name spelled out -->
          <Transition name="caption" mode="out-in">
            <span v-if="currentDiasporaOrigin" :key="currentDiasporaOrigin" class="endonym-deck">
              <span
                v-for="layer in diasporaCardsBehind"
                :key="layer"
                class="deck-card map-caption"
                :style="{ '--layer': layer }"
                aria-hidden="true"
              />
              <span class="origin-card map-caption">
                <CountryFlag
                  class="origin-flag"
                  :country="getCountry(currentDiasporaOrigin)"
                  mode="background"
                />
                <span>Born in {{ countryName(currentDiasporaOrigin) }}</span>
              </span>
            </span>
          </Transition>
        </div>
      </Transition>
    </ChallengePrompt>
    <FinalScales
      v-if="currentFinalChallenge?._type === 'scales-challenge' && !opening && !status"
      :challenge="currentFinalChallenge"
      :picks="scalesPicks"
      @clear="clearScalesPicks"
      @weigh="submitScales"
    />
    <FinalBirthOrder
      v-if="currentFinalChallenge?._type === 'birth-order-challenge' && !opening && !status"
      :key="questionSubject"
      :challenge="currentFinalChallenge"
      :picks="picks"
      :disabled="answered || gameStore.watching"
      @pick="onMultiPick"
    />
    <FinalGatecrashers
      v-if="currentFinalChallenge?._type === 'gatecrashers-challenge' && !opening && !status"
      :key="questionSubject"
      :challenge="currentFinalChallenge"
      :picks="picks"
      :disabled="answered || gameStore.watching"
      @pick="onMultiPick"
    />
    <FinalPodium
      v-if="podium && !opening && !resultShown"
      :key="questionSubject"
      :lineup="podium.lineup"
      :accessor-id="podium.accessorId"
      :picked="pickedCountry"
      :running="!!status"
      :disabled="answered || gameStore.watching"
      @pick="submitExtreme"
    />
    <!-- The easel stays up through the reveal — the true border draws itself
         in over the attempt before the next question sweeps both away -->
    <FinalBoundary
      v-if="currentFinalChallenge?._type === 'boundary-challenge' && !opening"
      :key="questionSubject"
      :challenge="currentFinalChallenge"
      :revealed="!!status"
      :time-up="timeUp"
      :judged="answer?._type === 'boundary-challenge' ? answer.drawn : undefined"
      @finished="onBoundaryFinished"
    />
    <!-- The night survives the reveal — lit countries glow in the dark while
         the lesson shows, then the whole scene eases back to daylight -->
    <Transition name="sunset-fade">
      <FinalSunsetBlitz
        v-if="currentFinalChallenge?._type === 'sunset-blitz-challenge'"
        :key="questionSubject"
        :challenge="currentFinalChallenge"
        :paused="!!opening"
        :revealed="!!status"
        @finished="onSunsetFinished"
      />
    </Transition>
    <!-- The night holds through the reveal — lit cities keep glowing, missed
         ones surface as cold dots — then fades with the mode transition -->
    <Transition name="sunset-fade">
      <FinalCityNocturne
        v-if="currentFinalChallenge?._type === 'city-nocturne-challenge'"
        :key="questionSubject"
        :challenge="currentFinalChallenge"
        :paused="!!opening"
        :revealed="!!status"
        @finished="onNocturneFinished"
      />
    </Transition>
    <!-- The Yearbook survives the reveal: the same page takes the year stamp
         and unfolds each headline's story, then swaps with the mode -->
    <FinalYearbook
      v-if="currentFinalChallenge?._type === 'yearbook-challenge'"
      :key="questionSubject"
      :challenge="currentFinalChallenge"
      :paused="!!opening"
      :revealed="!!status"
      @finished="onYearbookFinished"
    />
    <FinalChangeStage
      v-if="currentFinalChallenge?._type === 'change-challenge'"
      :key="questionSubject"
      :challenge="currentFinalChallenge"
      :paused="!!opening"
      :revealed="!!status"
      :time-up="timeUp"
      @finished="onChangeFinished"
    />
    <MapYearLabels v-if="birthYearEntries.length" :entries="birthYearEntries" />
    <!-- Endonym: hits wear the country's own name for the rest of the round;
         the reveal extends the chips to the whole dealt deck -->
    <MapYearLabels
      v-if="currentFinalChallenge?._type === 'endonym-challenge' && endonymLabelEntries.length"
      :entries="endonymLabelEntries"
    />
    <ChallengeResult
      v-if="status && resultShown"
      ref="resultCard"
      :key="questionSubject"
      :status="status"
      :correct-message="
        currentFinalChallenge?._type === 'city-nocturne-challenge' ? 'Success!' : undefined
      "
      :incorrect-message="verdict?.timedOut ? 'Time’s up.' : undefined"
      class="result"
      :class="{ aside: revealAside }"
      fit
    >
      <!-- Which card this item gets, and with which props, is declared in
           components/view/final/reveals.ts — a card whose subject has not
           resolved falls through to the lesson line below. -->
      <component :is="finalReveal.component" v-if="finalReveal" v-bind="finalReveal.props" />
      <FinalScales
        v-if="currentFinalChallenge?._type === 'scales-challenge'"
        :challenge="currentFinalChallenge"
        :picks="shownScalesPicks"
        revealed
      />
      <template v-if="lesson">{{ lesson }}</template>
      <!-- Stakes, not a fact: it rides the card's body so it keeps the cream
           scrim's contrast. -->
      <span v-if="livesLine" class="lives-line">{{ livesLine }}</span>
      <template v-if="verdict && !gameStore.watching" #exit>
        <FinalContinue :key="questionSubject" :subject="questionSubject" />
      </template>
    </ChallengeResult>

    <!-- The lit set, made readable: 54 highlighted countries are a wall at
         world zoom, so the roster gets its own surface and its rows answer.
         Keyed on the lineup: a redealt last question can follow one treaty
         with another, and the same mounted sheet would carry its
         typed filter and its scroll position into the next question.

         It leaves on the answer rather than parking as a handle — the roster
         is the question's surface and its rows are dead the moment one is
         picked. The exit lives in the sheet itself (`settled`): the parked
         transform and the tween that owns it are the composable's, so nothing
         out here can slide the sheet without being fought for the element. -->
    <MembershipSheet
      v-if="oddOneOutSubject && !opening"
      :key="membershipCountries.join()"
      :countries="membershipCountries"
      :subject="oddOneOutSubject"
      :total="oddOneOutTotal"
      :settled="answered"
      @pick="submitMembership"
    />
  </div>
</template>
<script lang="ts" setup>
import ChallengePrompt from '~/components/challenge/ChallengePrompt.vue'
import FinalBirthOrder from '~/components/challenge/FinalBirthOrder.vue'
import FinalBoundary from '~/components/challenge/FinalBoundary.vue'
import FinalCityNocturne from '~/components/challenge/FinalCityNocturne.vue'
import ChallengeTimerRadial from '~/components/challenge/ChallengeTimerRadial.vue'
import FinalContinue from '~/components/challenge/FinalContinue.vue'
import FinalGatecrashers from '~/components/challenge/FinalGatecrashers.vue'
import FinalPodium from '~/components/challenge/FinalPodium.vue'
import FinalScales from '~/components/challenge/FinalScales.vue'
import FinalSunsetBlitz from '~/components/challenge/FinalSunsetBlitz.vue'
import { finalPromptSources, finalRevealFor } from '~/components/view/final/reveals'
import FinalChangeStage from '~/components/challenge/FinalChangeStage.vue'
import FinalYearbook from '~/components/challenge/FinalYearbook.vue'
import MapYearLabels from '~/components/challenge/MapYearLabels.vue'
import TreatySeal from '~/components/challenge/TreatySeal.vue'
import MembershipSheet from '~/components/challenge/MembershipSheet.vue'
import OrganizationLogo from '~/components/challenge/OrganizationLogo.vue'
import ChallengeResult from '~/components/feedback/ChallengeResult.vue'
import FinalQuestionCard from '~/components/feedback/FinalQuestionCard.vue'
import GauntletIntro from '~/components/feedback/GauntletIntro.vue'
import SourceInfo from '~/components/feedback/SourceInfo.vue'
import { BORDERS } from '~~/data/borders.gen'
import { CHANGES } from '~~/data/changes.gen'
import { COUNTRIES } from '~~/data/countries.gen'
import { ORGANIZATION_FACTS, OrganizationVector } from '~~/types/organization.type'
import { treatyMeta } from '~~/types/treaty.type'
import type { Attribution } from '~~/lib/attribution'
import {
  boundaryStory,
  changeAccepted,
  changeDecade,
  countsAsFinalPick,
  finalPick,
  finalPickBeats,
  finalPickHits,
  finalPicksDecided,
  confirmsMapTap,
  isMultiPick,
  madeAcceptedCountries,
  GAUNTLET_LIVES,
  getFinalChallengeDetails,
  isCorrectFinalAnswer,
  languageSpeakers,
  COLOR_CODED_REGIONS,
  regionOfMapCode,
  spentFinalPicks,
  yearbookYear,
} from '~~/lib/challenges/final-challenge'
import { birthOrder, birthYear, replayBirthOrder } from '~~/lib/birth-order'
import { countryEndonym, countryName, getCountry } from '~~/lib/country'
import { formatEventYear } from '~~/lib/timeline'
import { seatVerdictOn } from '~~/lib/seat-view'
import { useEdgeBerth } from '~~/lib/use-edge-berth'
import { usePromptBerth } from '~~/lib/use-prompt-berth'
import { useIsRailless } from '~~/lib/use-viewport'
import {
  finalOpeningEndsAt,
  finalQuestionNumber,
  finalQuestionSeconds,
  finalStageSeconds,
  finalVerdictLeadMs,
  podiumOf,
} from '~~/lib/final-timing'
import { FINAL_CARD_TOTAL_MS } from '~~/lib/round-beats'
import { useVerdictLead } from '~~/lib/use-verdict-lead'
import { useDeadlineClock } from '~~/lib/use-deadline-clock'
import { useSeatRecord } from '~~/lib/use-seat-record'
import { useSeatClockStart } from '~~/lib/use-seat-clock'
import { readServerNow } from '~~/lib/use-server-now'
import { createRedeliver, useClientEvents } from '~~/lib/events/client-side'
import { playableCountries } from '~~/lib/game-rules'
import { gatecrashers, replayDoor } from '~~/lib/gatecrashers'
import { membersOf, treatyPartyCount } from '~~/lib/odd-one-out'
import { listJoin } from '~~/lib/strings'
import { formatCompact } from '~~/lib/number'
import { REGION_LABELS } from '~~/lib/variant'
import { finalAnswerOnHand } from '~~/lib/wire-view'
import type { FinalChallengeAnswer } from '~~/types/challenges/final-challenge.type'
import { isMapClickEvent } from '~~/types/events.types'
import { type ISOCountryCode, isValidISOCode } from '~~/types/geography.types'

const {
  currentFinalChallenge,
  clearBoard,
  update,
  gameStore,
  currentMove,
  game,
  seatCursor,
  seatEcho,
  previewVerdict,
} = useClientEvents()

/**
 * The question on screen. The shell lives for the whole gauntlet run (it is
 * keyed on the walk), and every question is its own subject: the server only
 * deals the next one when the previous verdict's hold ends, so the head of
 * the gauntlet IS the question this subject names — through its verdict too.
 */
const questionSubject = computed(() => seatCursor.value?.subject ?? '')

/** The server's verdict on the question on screen. */
const verdict = computed(() => seatVerdictOn(seatCursor.value, 'final'))

/** The verdict: the server's, or this seat's own preview until it lands. */
const status = computed<'correct' | 'incorrect' | undefined>(() => {
  if (verdict.value) return verdict.value.correct ? 'correct' : 'incorrect'
  return gameStore.previewStatus
})

const gauntlet = computed(() =>
  currentMove.value?.challenge?._type === 'final-challenge'
    ? currentMove.value.challenge
    : undefined
)

/** The map is this question's answer, so neither prompt nor card may cover it. */
const revealAside = computed(() => currentFinalChallenge.value?._type === 'gatecrashers-challenge')
const railless = useIsRailless()
const resultCard = ref<InstanceType<typeof ChallengeResult>>()
const asideCard = computed(() =>
  revealAside.value ? (resultCard.value?.$el as HTMLElement | undefined) : undefined
)
const promptHost = ref<InstanceType<typeof ChallengePrompt>>()
usePromptBerth(
  computed(() => promptHost.value?.$el as HTMLElement | undefined),
  () => revealAside.value,
  'final-prompt'
)
useEdgeBerth(asideCard, 'right', () => !railless.value, 'reveal-right')
useEdgeBerth(asideCard, 'bottom', () => railless.value, 'reveal-bottom')

const knockedOut = computed(() => !!verdict.value?.knockedOut)

/** What this tab sent, until the server's verdict carries the answer it graded. */
const sent = ref<{ subject: string; answer: FinalChallengeAnswer }>()
const answer = computed(() =>
  verdict.value
    ? verdict.value.submittedAnswer
    : sent.value?.subject === questionSubject.value
      ? sent.value.answer
      : undefined
)

/** The single country the graded answer names, the runner's and the booth's alike. */
const pickedCountry = computed(() =>
  answer.value && 'isoCode' in answer.value ? answer.value.isoCode : undefined
)

const podium = computed(() => podiumOf(currentFinalChallenge.value))

/** The question has played its own verdict out: the result, the map's reveal and
 *  the spent heart may land. */
const resultShown = useVerdictLead({
  subject: () => questionSubject.value,
  graded: () => !!status.value,
  landedAt: () =>
    verdict.value && sent.value?.subject !== questionSubject.value
      ? seatCursor.value?.enteredAt
      : undefined,
  leadMs: () => finalVerdictLeadMs(currentFinalChallenge.value, !!pickedCountry.value),
})

/** Lit and framed, never `map.reveal`, where the card already carries the answer. Focus is
 *  re-aimed, never cleared — clearing queues a rest-view tween that stomps the reveal camera. */
const drawReveal = () => {
  const challenge = currentFinalChallenge.value
  if (!status.value || !resultShown.value || !challenge) return
  const { map } = gameStore
  switch (challenge._type) {
    case 'region-challenge':
      map.reveal = challenge.country
      return
    case 'min-challenge':
    case 'max-challenge': {
      // Stat ties share the podium — mark the country the player actually got
      // right, not the dealt extreme it happens to equal.
      const shown =
        status.value === 'correct' ? (pickedCountry.value ?? challenge.country) : challenge.country
      map.highlighted.clear()
      map.focus = [shown]
      map.highlighted.add(shown)
      return
    }
    case 'gatecrashers-challenge': {
      const members = membersOf(challenge.organization)
      const crashers = gatecrashers(challenge)
      for (const isoCode of members) map.tints[isoCode] = 'optimal'
      for (const isoCode of crashers) map.tints[isoCode] = 'stray'
      map.focus = [...members, ...crashers]
      return
    }
    case 'treaty-challenge': {
      const odd = challenge.holdout
      map.highlighted.clear()
      map.focus = [odd]
      map.highlighted.add(odd)
      return
    }
    case 'language-challenge':
      for (const speaker of languageSpeakers(challenge.language)) map.highlighted.add(speaker)
      return
    case 'made-challenge':
      for (const exporter of madeAcceptedCountries(challenge.commodity)) {
        map.highlighted.add(exporter)
      }
      return
    case 'birth-order-challenge':
      map.focus = [...challenge.countries]
      return
    case 'change-challenge': {
      for (const accepted of changeAccepted(challenge)) map.highlighted.add(accepted)
      const story = CHANGES[challenge.slug]
      if (story) map.pinAnswer = story.coordinates
      return
    }
    case 'endonym-challenge':
      for (const isoCode of challenge.countries) map.tints[isoCode] ??= 'inefficient'
      return
    case 'diaspora-challenge': {
      const { origins, accepted } = challenge
      for (const [leading] of accepted) map.tints[leading] ??= 'inefficient'
      for (const origin of origins) map.tints[origin] ??= 'endpoint'
      // arcForPair bows a directed key, so the corridors read as travel
      // rather than as borders.
      map.landRoutes = origins.map((origin, beat) => `${origin}>${accepted[beat][0]}`)
      map.focus = [...origins, ...accepted.map(([leading]) => leading)]
    }
  }
}

/** The multi-pick taps as they land — a rejoin and the booth paint them too. */
const paintPicks = () => {
  const challenge = currentFinalChallenge.value
  if (!isMultiPick(challenge)) return
  if (challenge._type === 'birth-order-challenge') {
    const { placed } = replayBirthOrder(challenge, picks.value)
    const last = picks.value.at(-1)
    for (const isoCode of challenge.countries) {
      const waiting = isoCode === last ? 'stray' : 'endpoint'
      gameStore.map.tints[isoCode] = placed.includes(isoCode) ? 'optimal' : waiting
    }
    return
  }
  if (challenge._type === 'gatecrashers-challenge') {
    const { caught, slips } = replayDoor(challenge, picks.value)
    for (const isoCode of challenge.lineup) gameStore.map.tints[isoCode] = 'endpoint'
    for (const isoCode of caught) gameStore.map.tints[isoCode] = 'stray'
    for (const isoCode of slips) gameStore.map.tints[isoCode] = 'optimal'
    return
  }
  picks.value.forEach((isoCode, beat) => {
    const hit = finalPickHits(challenge, picks.value.slice(0, beat + 1))
    const landed = hit > finalPickHits(challenge, picks.value.slice(0, beat))
    gameStore.map.tints[isoCode] = landed ? 'optimal' : 'stray'
  })
}

/** Graded, or sent for the verdict that brings a withheld answer. */
const answered = computed(() => !!status.value || !!answer.value)

// ONE exit for every answer: the redeliver loop keeps it alive past socket
// blips, and the subject echo — captured at answer time — pins it to the
// question it was given on, so a delivery that loses the race with the
// question cap lands on a spent subject.
const finalRedeliver = createRedeliver('final answer')
onBeforeUnmount(() => finalRedeliver.dispose())
const submitFinalAnswer = (submittedAnswer: FinalChallengeAnswer) => {
  // The booth mounts this stage read-only, and the auto-finishing modes'
  // clocks call here with no user input: a watcher must neither preview an
  // answer the runner never gave nor arm a minute of doomed redelivery.
  if (gameStore.watching) return
  const subject = questionSubject.value
  const challenge = currentFinalChallenge.value
  sent.value = { subject, answer: submittedAnswer }
  if (challenge && finalAnswerOnHand(challenge)) {
    previewVerdict(checkAnswer(submittedAnswer) ? 'correct' : 'incorrect', subject)
  }
  const echo = seatEcho(subject)
  return finalRedeliver.deliver(() =>
    update({ event: 'submit-final-challenge-answer', submittedAnswer, ...echo })
  )
}

/** The board the gauntlet was dealt from — the verdict's scope, and the
 *  ranking the stat scorecard reads. */
const challengePool = computed(() => (game.value ? playableCountries(game.value) : []))

/** The result beat's verdict — the same shared function the server runs. */
const checkAnswer = (submittedAnswer: FinalChallengeAnswer): boolean => {
  const challenge = currentFinalChallenge.value
  if (!challenge) return false
  return isCorrectFinalAnswer({ challenge, submittedAnswer })
}

// Payload-driven progress: totals survive redeals, hearts mirror the server
const totalChallengeCount = computed(() => gauntlet.value?.totalCount ?? 0)
const livesRemaining = computed(() => gauntlet.value?.lives ?? 0)
const initialLives = computed(() =>
  gauntlet.value ? GAUNTLET_LIVES[gauntlet.value.difficulty] : 0
)
const currentChallengeCount = computed(() =>
  gauntlet.value ? finalQuestionNumber(gauntlet.value) : 0
)

/** What the hearts show: the server spends the life in the verdict's own
 *  save, so the player and every watcher break it on the same frame. */
const displayedLives = ref(livesRemaining.value)
watch(
  () => [resultShown.value || !status.value, knockedOut.value ? 0 : livesRemaining.value] as const,
  ([settled, lives]) => {
    if (settled) displayedLives.value = lives
  },
  { immediate: true, flush: 'sync' }
)

/** Scales picks stay local until they are weighed: every one can be taken back. */
const scalesPicks = ref<ISOCountryCode[]>([])
const shownScalesPicks = computed(() =>
  answer.value?._type === 'scales-challenge' ? answer.value.isoCodes : scalesPicks.value
)

/** Multi-pick taps this tab made, ahead of the record that keeps them (`spend-pick`). */
const localPicks = ref<ISOCountryCode[]>([])
const { spendPick } = useSeatRecord()
const picks = computed<ISOCountryCode[]>(() => {
  if (!isMultiPick(currentFinalChallenge.value)) return []
  if (answer.value && 'isoCodes' in answer.value) return answer.value.isoCodes
  const held = spentFinalPicks(seatCursor.value?.spent)
  return localPicks.value.length > held.length ? localPicks.value : held
})

const isNocturne = computed(() => currentFinalChallenge.value?._type === 'city-nocturne-challenge')

const progressLine = computed(() => {
  const challenge = currentFinalChallenge.value
  if (!isMultiPick(challenge) || status.value) return undefined
  if (challenge._type === 'birth-order-challenge' || challenge._type === 'gatecrashers-challenge') {
    return undefined
  }
  const hits = finalPickHits(challenge, picks.value)
  const beats = finalPickBeats(challenge)
  return `${Math.min(picks.value.length + 1, beats)} of ${beats} · ${hits} right · ${challenge.quota} to pass`
})

const currentEndonym = computed(() => {
  const challenge = currentFinalChallenge.value
  if (challenge?._type !== 'endonym-challenge' || status.value) return undefined
  const isoCode = challenge.countries[picks.value.length]
  return isoCode ? countryEndonym(isoCode) : undefined
})

/** The country of birth the live beat is asking about. */
const currentDiasporaOrigin = computed(() => {
  const challenge = currentFinalChallenge.value
  if (challenge?._type !== 'diaspora-challenge' || status.value) return undefined
  return challenge.origins[picks.value.length]
})

// The origins still to come, counted by the deck's ghost cards
const diasporaCardsBehind = computed(() => {
  const challenge = currentFinalChallenge.value
  if (challenge?._type !== 'diaspora-challenge') return 0
  return Math.max(0, challenge.origins.length - picks.value.length - 1)
})

// The fanned cards behind the live one — the endonyms still to come
const endonymCardsBehind = computed(() => {
  const challenge = currentFinalChallenge.value
  if (challenge?._type !== 'endonym-challenge') return 0
  return Math.max(0, challenge.countries.length - picks.value.length - 1)
})

// Endonym chips: during the hunt only hit beats wear the country's own name;
// at the reveal the whole dealt deck does
const endonymLabelEntries = computed(() => {
  const challenge = currentFinalChallenge.value
  if (challenge?._type !== 'endonym-challenge') return []
  const revealAll = !!status.value
  return challenge.countries
    .filter((isoCode, beat) => revealAll || picks.value[beat] === isoCode)
    .map(isoCode => ({ isoCode, label: countryEndonym(isoCode)! }))
})

// The dealt countries wear their years at the reveal, landing oldest first.
const birthYearEntries = computed(() => {
  const challenge = currentFinalChallenge.value
  if (challenge?._type !== 'birth-order-challenge' || !status.value) return []
  return birthOrder(challenge).map(isoCode => ({ isoCode, label: String(birthYear(isoCode)) }))
})

const lesson = computed(() => {
  const challenge = currentFinalChallenge.value
  if (!challenge || !status.value) return undefined

  switch (challenge._type) {
    case 'min-challenge':
    case 'max-challenge':
      // MinMaxReveal ranks the whole board — the number alone said nothing
      // about how far ahead of (or behind) everyone else the answer sits
      return undefined
    case 'region-challenge': {
      // "X is part of Europe" restated the question. The region's size and
      // the country's neighbours in it are the facts worth carrying out.
      const country = COUNTRIES[challenge.country]
      const region = REGION_LABELS[country.region]
      const siblings = Object.values(COUNTRIES).filter(other => other.region === country.region)
      const people = siblings.reduce(
        (total, other) => total + (other.people.population?.amount ?? 0),
        0
      )
      const neighbours = (BORDERS[challenge.country] ?? [])
        .filter(isoCode => COUNTRIES[isoCode]?.region === country.region)
        .slice(0, 3)
        .map(isoCode => countryName(COUNTRIES[isoCode]))
      const neighbourLine = neighbours.length
        ? ` Its neighbours there include ${listJoin(neighbours)}.`
        : ''
      return `${countryName(country)} is one of ${siblings.length} countries in ${region}, together home to ${formatCompact(people)} people.${neighbourLine}`
    }
    case 'language-challenge':
      // LanguageReveal carries the whole roster and its reach
      return undefined
    case 'gatecrashers-challenge':
      // GatecrashersReveal says why each one is outside
      return undefined
    case 'treaty-challenge':
      // OddOneOutReveal carries the dossier: what the instrument is,
      // how the holdout stands apart, and what it belongs to instead
      return undefined
    case 'birth-order-challenge':
      // BirthOrderReveal carries the timeline
      return undefined
    case 'made-challenge':
      // MadeReveal carries the ranked card
      return undefined
    case 'scales-challenge': {
      // The beam shows the numbers — the lesson recaps the coalition
      if (!shownScalesPicks.value.length) return undefined
      return `Your side: ${shownScalesPicks.value.map(isoCode => countryName(COUNTRIES[isoCode])).join(' + ')}.`
    }
    case 'sunset-blitz-challenge':
      // SunsetReveal carries the whole scorecard
      return undefined
    case 'city-nocturne-challenge':
      // NocturneReveal carries the whole scorecard
      return undefined
    case 'boundary-challenge': {
      // The border's story where the atlas has one; the easel overlay is the
      // visual lesson either way
      const [first, second] = challenge.countries
      return (
        boundaryStory(challenge.countries) ??
        `The real ${countryName(COUNTRIES[first])}–${countryName(COUNTRIES[second])} line draws itself in over yours.`
      )
    }
    case 'endonym-challenge':
      // EndonymReveal carries the whole scorecard
      return undefined
    case 'diaspora-challenge':
      // DiasporaReveal carries the whole scorecard
      return undefined
    case 'change-challenge': {
      // The whole point of the round: name the place, then say what did it
      const story = CHANGES[challenge.slug]
      if (!story) return undefined
      // Four countries hold Lake Chad, so this is a list, not a pair:
      // "Chad, Niger, Nigeria and Cameroon" rather than three ands.
      const names = story.countries.filter(isValidISOCode).map(iso => countryName(COUNTRIES[iso]))
      const decade = challenge.decadeTolerance === undefined ? undefined : changeDecade(challenge)
      const dialed = answer.value?._type === 'change-challenge' ? answer.value.decade : undefined
      const dialedLine =
        dialed !== undefined && dialed !== decade ? `; you dialed the ${dialed}s` : ''
      const decadeLine =
        decade === undefined ? '' : ` The change began in the ${decade}s${dialedLine}.`
      return `${story.name}, ${listJoin(names)} — ${story.description}${decadeLine}`
    }
    case 'yearbook-challenge': {
      // The stamped page carries the stories — this line lands the
      // simultaneity: everything up there shares one year
      const year = yearbookYear(challenge)
      if (year === undefined) return undefined
      const dialed = answer.value?._type === 'yearbook-challenge' ? answer.value.year : undefined
      const dialedLine =
        dialed !== undefined && dialed !== year ? ` — you dialed ${formatEventYear(dialed)}.` : '.'
      return `All of it happened in ${formatEventYear(year)}${dialedLine}`
    }
    default:
      return undefined
  }
})

const livesLine = computed(() => {
  if (!verdict.value || verdict.value.correct) return undefined
  if (knockedOut.value) return 'Out of lives — back to the board race.'
  const spent = livesRemaining.value
    ? `A life is spent — ${livesRemaining.value} left.`
    : 'Your last spare life is spent — one more miss sends you back to the board.'
  const mustRepeat = (gauntlet.value?.turn ?? 0) + 1 >= totalChallengeCount.value
  return mustRepeat ? `${spent} The last question has to be won, so you get another.` : spent
})

/** Where the current gate's question comes from, by challenge kind. The
 *  reveal cards (sunset, nocturne, made) carry their own credit rows. */
const promptSources = computed<Attribution[] | undefined>(() =>
  finalPromptSources(currentFinalChallenge.value)
)

/**
 * The item's reveal card, resolved through the registry. Undefined when the
 * item has no bespoke card, or when its subject (a lazily-loaded exporter
 * table, a per-round tally) has not landed yet — either way the shell falls
 * through to its lesson line.
 */
const finalReveal = computed(() => {
  const challenge = currentFinalChallenge.value
  if (!challenge) return undefined
  const graded = answer.value
  return finalRevealFor({
    challenge,
    picked: pickedCountry.value,
    regions: game.value?.regions,
    pool: challengePool.value,
    sunset: graded?._type === 'sunset-blitz-challenge' ? graded.namedCountries : undefined,
    nocturneCities: graded?._type === 'city-nocturne-challenge' ? graded.namedCities : undefined,
    picks: picks.value,
  })
})

const details = computed(() => {
  if (!currentFinalChallenge.value) return undefined
  return getFinalChallengeDetails({
    challenge: currentFinalChallenge.value,
    regions: game.value?.regions,
  })
})

/**
 * What the club or instrument the question names actually IS, for the `?`
 * beside the prompt. "Not bound by the Rome Statute" is unanswerable — and
 * unteachable — if you have never heard of it, and the editorial line each
 * one already carries is exactly that explainer. Same `purpose` the reveal
 * quotes, so the question and its answer can never describe it differently.
 */
const subjectDefinition = computed<{ label: string; definition: string } | undefined>(() => {
  const challenge = currentFinalChallenge.value
  if (challenge?._type === 'gatecrashers-challenge') {
    const facts = ORGANIZATION_FACTS[challenge.organization]
    return { label: OrganizationVector[challenge.organization], definition: facts.purpose }
  }
  if (challenge?._type === 'treaty-challenge') {
    const meta = treatyMeta(challenge.treaty)
    return { label: meta.name, definition: meta.purpose }
  }
  return undefined
})

/** The lit set for an odd-one-out question — the sheet lists exactly this. */
const membershipCountries = ref<ISOCountryCode[]>([])

/** What the lit countries share, when the question is an odd-one-out. */
const oddOneOutSubject = computed(() => {
  const challenge = currentFinalChallenge.value
  if (challenge?._type === 'treaty-challenge') return treatyMeta(challenge.treaty).shortName
  return undefined
})

/** How many countries the instrument binds worldwide — the lineup is
 *  a sample of it, and the roster's eyebrow says which. */
const oddOneOutTotal = computed(() => {
  const challenge = currentFinalChallenge.value
  // The holdout is on the sheet but is not one of the bound — count it in, so
  // "24 of 192" matches what the roster actually holds.
  if (challenge?._type === 'treaty-challenge') return treatyPartyCount(challenge.treaty) + 1
  return undefined
})

const triggerMembershipChallenge = () => {
  const challenge = currentFinalChallenge.value
  // The lineup is dealt, not derived: it is sampled, so re-deriving it here
  // would hand two players different questions and reshuffle one on remount.
  if (challenge?._type === 'treaty-challenge') {
    membershipCountries.value = challenge.lineup
    for (const isoCode of challenge.lineup) gameStore.map.highlighted.add(isoCode)
    // Open on the lit set, not the whole planet — the water modes' precedent:
    // the camera sits on its subject. The sheet's berth claim keeps the frame
    // above the roster.
    gameStore.map.focus = [...challenge.lineup]
  }
  if (podium.value) {
    const { lineup } = podium.value
    membershipCountries.value = lineup
    for (const isoCode of lineup) gameStore.map.highlighted.add(isoCode)
    gameStore.map.focus = [...lineup]
  }
  if (challenge?._type === 'birth-order-challenge') {
    gameStore.map.focus = [...challenge.countries]
    paintPicks()
  }
  if (challenge?._type === 'gatecrashers-challenge') {
    gameStore.map.focus = [...challenge.lineup]
    paintPicks()
  }
  if (challenge?._type === 'scales-challenge') {
    gameStore.map.tints[challenge.target] = 'endpoint'
    gameStore.map.focus = [challenge.target]
  }
  // The world behind the easel goes silhouette — its drawn borders would
  // hand the boundary round its answer
  gameStore.map.solo = challenge?._type === 'boundary-challenge'
}

// A new question is a new subject — the one moment question-local state resets.
watch(questionSubject, () => {
  gameStore.map.reveal = undefined
  gameStore.map.revealStat = undefined
  previewVerdict(undefined, questionSubject.value)
  // World of Change drops the subject's pin at its reveal
  gameStore.map.pinAnswer = undefined
  gameStore.map.highlighted.clear()
  gameStore.map.tints = {}
  // The diaspora reveal draws its journeys here — the next gate starts clean
  gameStore.map.landRoutes = []
  gameStore.map.focus = []
  gameStore.map.focusContext = []
  gameStore.map.frame = undefined
  gameStore.map.framePad = undefined
  gameStore.map.spotlight = []
  membershipCountries.value = []
  scalesPicks.value = []
  localPicks.value = []
  opening.value = openingFor()

  triggerMembershipChallenge()
})

// The verdict washes the map for everyone watching this seat, the booth
// included — and brings any answer the wire withheld until now.
watch(verdict, landed => {
  if (landed) previewVerdict(landed.correct ? 'correct' : 'incorrect', landed.subject)
})
watch(picks, paintPicks)
// By content, not identity: every snapshot rebuilds the verdict, and a redraw re-aims
// the camera the player may have moved.
watch(
  () => JSON.stringify([status.value, answer.value, resultShown.value]),
  () => {
    paintPicks()
    drawReveal()
  }
)

// The heart that just emptied — only a LIVE drop breaks one, so a remount
// with lives already spent (rejoin, reload) never replays old heartbreak.
// Registered after the challenge watcher above: its status reset flushes
// first, so the confirming payload lands as a no-op here instead of a
// phantom second drop.
const lostHeart = ref(0)
watch(displayedLives, (now, before) => {
  if (now < before) lostHeart.value = before
})

const difficulty = computed(() => game.value?.difficulty ?? 'normal')
const onFirstQuestion = computed(() => (gauntlet.value?.turn ?? 0) === 0)
const openingEndsAt = computed(() =>
  seatCursor.value
    ? finalOpeningEndsAt(
        currentFinalChallenge.value,
        difficulty.value,
        seatCursor.value,
        onFirstQuestion.value
      )
    : 0
)

/** The cards this question still owes: none for the booth, a verdict, or a
 *  remount once its clock is running. */
const openingFor = (): 'intro' | 'card' | undefined => {
  if (gameStore.watching || seatCursor.value?.step !== 'final') return undefined
  const left = openingEndsAt.value - readServerNow()
  if (left <= 0) return undefined
  return onFirstQuestion.value && left > FINAL_CARD_TOTAL_MS ? 'intro' : 'card'
}
const opening = ref(openingFor())
const cardKicker = computed(() =>
  (gauntlet.value?.turn ?? 0) >= totalChallengeCount.value
    ? 'One more last question'
    : `Question ${currentChallengeCount.value} of ${totalChallengeCount.value}`
)

const startSeatClock = useSeatClockStart()
watch(opening, card => {
  if (!card) startSeatClock(questionSubject.value)
})
// The server's clock starts whether or not the card's own timeline got there.
const { secondsOnClock: openingSecondsLeft } = useDeadlineClock(openingEndsAt)
watch(openingSecondsLeft, left => {
  if (!left) opening.value = undefined
})

const { secondsOnClock } = useDeadlineClock(() =>
  seatCursor.value?.step === 'final' ? seatCursor.value.deadline : undefined
)
const answerSeconds = computed(() =>
  currentFinalChallenge.value
    ? (finalQuestionSeconds(currentFinalChallenge.value, difficulty.value) ?? 0)
    : 0
)
const answerSecondsLeft = computed(() => Math.min(secondsOnClock.value, answerSeconds.value))
const timeUp = computed(
  () =>
    seatCursor.value?.step === 'final' &&
    seatCursor.value.deadline !== undefined &&
    secondsOnClock.value === 0
)
const showsAnswerClock = computed(
  () =>
    !!currentFinalChallenge.value &&
    finalStageSeconds(currentFinalChallenge.value, difficulty.value) === undefined &&
    answerSeconds.value > 0 &&
    !opening.value &&
    !answered.value
)
watch(timeUp, up => {
  if (up && !answered.value) submitScales()
})

const clearScalesPicks = () => {
  for (const isoCode of scalesPicks.value) gameStore.map.highlighted.delete(isoCode)
  scalesPicks.value = []
}

/**
 * The one odd-one-out submission — the map tap and a sheet row both land here.
 *
 * Taps outside the lineup are ignored, and that guard is load-bearing. Once the
 * lit set is capped, plenty of countries off it are ALSO genuinely not bound —
 * 78 of them by the Arms Trade Treaty alone — so an ungated map would punish a player for correctly
 * naming one of them. The lineup is the whole question; the map is just another
 * way to point at it.
 */
const submitMembership = (isoCode: ISOCountryCode) => {
  const challenge = currentFinalChallenge.value
  if (answered.value) return
  if (!membershipCountries.value.includes(isoCode)) return
  if (challenge?._type !== 'treaty-challenge') return

  submitFinalAnswer({ _type: challenge._type, isoCode })
}

const submitExtreme = (isoCode: ISOCountryCode) => {
  const challenge = currentFinalChallenge.value
  if (answered.value) return
  if (challenge?._type !== 'min-challenge' && challenge?._type !== 'max-challenge') return
  submitFinalAnswer({ _type: challenge._type, isoCode })
}

const submitScales = () => {
  const challenge = currentFinalChallenge.value
  if (challenge?._type !== 'scales-challenge' || !scalesPicks.value.length) return

  // No map.reveal here — the beam card carries the verdict; the country
  // dossier would just shout the target's population over it
  submitFinalAnswer({ _type: 'scales-challenge', isoCodes: [...scalesPicks.value] })
}

const onNocturneFinished = (namedCities: string[]) => {
  const challenge = currentFinalChallenge.value
  if (challenge?._type !== 'city-nocturne-challenge') return

  const submittedAnswer = { _type: 'city-nocturne-challenge', namedCities } as const

  submitFinalAnswer(submittedAnswer)
}

const onBoundaryFinished = (drawn: [number, number][]) => {
  const challenge = currentFinalChallenge.value
  if (challenge?._type !== 'boundary-challenge') return

  const submittedAnswer = { _type: 'boundary-challenge', drawn } as const

  submitFinalAnswer(submittedAnswer)
}

/** Only the dial difficulties come through here — the stage holds the tapped
 *  country until the decade commits, so both halves land as one answer. */
const onChangeFinished = ({ isoCode, decade }: { isoCode: ISOCountryCode; decade: number }) => {
  const challenge = currentFinalChallenge.value
  if (challenge?._type !== 'change-challenge') return

  const submittedAnswer = { _type: 'change-challenge', isoCode, decade } as const
  submitFinalAnswer(submittedAnswer)
}

const onYearbookFinished = (year: number) => {
  const challenge = currentFinalChallenge.value
  if (challenge?._type !== 'yearbook-challenge') return

  const submittedAnswer = { _type: 'yearbook-challenge', year } as const

  submitFinalAnswer(submittedAnswer)
}

const onSunsetFinished = (named: ISOCountryCode[]) => {
  const challenge = currentFinalChallenge.value
  if (challenge?._type !== 'sunset-blitz-challenge') return

  const submittedAnswer = { _type: 'sunset-blitz-challenge', namedCountries: named } as const

  submitFinalAnswer(submittedAnswer)
}

const onMultiPick = (isoCode: string) => {
  const challenge = currentFinalChallenge.value
  if (answered.value || !isMultiPick(challenge)) return
  if (!isValidISOCode(isoCode) || !countsAsFinalPick(challenge, picks.value, isoCode)) return
  const beat = picks.value.length
  localPicks.value = [...picks.value, isoCode]
  if (finalPicksDecided(challenge, localPicks.value)) {
    submitFinalAnswer({ _type: challenge._type, isoCodes: localPicks.value })
  } else {
    void spendPick(questionSubject.value, finalPick(beat, isoCode))
  }
}

/** The answer the first tap selected, waiting on its second. */
const armedTap = ref<string>()
const disarmTap = () => {
  const armed: string[] = gameStore.map.ringed
  if (armed.length) {
    gameStore.map.tints = Object.fromEntries(
      Object.entries(gameStore.map.tints).filter(
        ([isoCode, tint]) => tint !== 'endpoint' || !armed.includes(isoCode)
      )
    )
  }
  armedTap.value = undefined
  gameStore.map.ringed = []
}
watch([questionSubject, answered], disarmTap)

/** True once the same answer is tapped twice; a first tap only selects it. */
const confirmTap = (isoCode: string): boolean => {
  const challenge = currentFinalChallenge.value
  const region = challenge?._type === 'region-challenge' ? regionOfMapCode(isoCode) : undefined
  const tap = region ?? isoCode
  if (armedTap.value === tap) return true
  disarmTap()

  const selectable = membershipCountries.value.length
    ? (membershipCountries.value as string[]).includes(isoCode)
    : isValidISOCode(isoCode) || !!region
  if (!selectable) return false
  armedTap.value = tap
  gameStore.map.ringed = (region ? COLOR_CODED_REGIONS[region].countries : [isoCode]).filter(
    isValidISOCode
  )
  if (!region) gameStore.map.tints[isoCode as ISOCountryCode] = 'endpoint'
  return false
}

const onMapClick = (event: Event) => {
  if (!isMapClickEvent(event)) return
  if (opening.value) return
  // Answer revealed — ignore clicks so the result can't be re-submitted or
  // the zoomed-in highlight repainted while the server settles the outcome
  if (answered.value) return
  if (!currentFinalChallenge.value) return
  const { isoCode } = event.detail
  if (confirmsMapTap(currentFinalChallenge.value) && !confirmTap(isoCode)) return

  switch (currentFinalChallenge.value._type) {
    case 'region-challenge':
      {
        const selectedRegion = regionOfMapCode(isoCode)
        if (!selectedRegion) {
          throw new ReferenceError(`Unable to identify region: ${isoCode}`)
        }

        const submittedAnswer = { _type: 'region-challenge', region: selectedRegion } as const

        submitFinalAnswer(submittedAnswer)
      }
      break
    case 'max-challenge':
    case 'min-challenge':
      submitExtreme(isoCode as ISOCountryCode) // We check this in the backend
      break
    case 'language-challenge':
      {
        if (!isValidISOCode(isoCode)) {
          return console.error(`Unsupported country: ${isoCode}`)
        }

        const submittedAnswer = { _type: 'language-challenge', isoCode } as const

        submitFinalAnswer(submittedAnswer)
      }
      break
    case 'birth-order-challenge':
    case 'gatecrashers-challenge':
    case 'diaspora-challenge':
    case 'endonym-challenge':
      onMultiPick(isoCode)
      break
    case 'change-challenge':
      {
        // Where the decade is also asked, the stage owns the answer: it holds
        // this tap until the dial commits and submits both together.
        if (currentFinalChallenge.value.decadeTolerance !== undefined) break
        if (!isValidISOCode(isoCode)) {
          return console.error(`Unsupported country: ${isoCode}`)
        }
        const submittedAnswer = { _type: 'change-challenge', isoCode } as const

        submitFinalAnswer(submittedAnswer)
      }
      break
    case 'made-challenge':
      {
        if (!isValidISOCode(isoCode)) {
          return console.error(`Unsupported country: ${isoCode}`)
        }
        const submittedAnswer = { _type: 'made-challenge', isoCode } as const

        submitFinalAnswer(submittedAnswer)
      }
      break
    case 'treaty-challenge':
      submitMembership(isoCode as ISOCountryCode)
      break
    case 'scales-challenge':
      {
        const challenge = currentFinalChallenge.value
        if (!isValidISOCode(isoCode) || isoCode === challenge.target) return

        // Toggle the pick; the panel's Weigh in submits
        const picked = scalesPicks.value.indexOf(isoCode)
        if (picked >= 0) {
          scalesPicks.value.splice(picked, 1)
          gameStore.map.highlighted.delete(isoCode)
        } else if (scalesPicks.value.length < challenge.maxPicks) {
          scalesPicks.value.push(isoCode)
          gameStore.map.highlighted.add(isoCode)
        }
      }
      break
    case 'sunset-blitz-challenge':
    case 'city-nocturne-challenge':
    case 'boundary-challenge':
    case 'yearbook-challenge':
      // Off-map modes — the map is scenery while the easel, page or night holds
      break
    default:
      console.error(`Unsupported final event type`, currentFinalChallenge.value)
      break
  }
}

onBeforeMount(() => {
  // Clear out our global state
  clearBoard()
  triggerMembershipChallenge()
  if (verdict.value) {
    previewVerdict(verdict.value.correct ? 'correct' : 'incorrect', verdict.value.subject)
  }
  paintPicks()
  drawReveal()
  document.addEventListener('mapClick', onMapClick)
})
onBeforeUnmount(() => {
  clearBoard()
  document.removeEventListener('mapClick', onMapClick)
})
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/ink' as *;
@use '~/assets/scss/rules/breakpoints' as *;
// The gauntlet stacks its beats from the top (the result follows the
// question), not against both edges.
.view-final-challenge {
  justify-content: flex-start;
}

// The keyed swap wrapper inside the shared prompt column keeps the recipe —
// the whole beat (counter, logo, question) lifts away and settles as one.
// The verdict dims the question column only, never the corner's lives.
header .prompt {
  gap: 1rem;
  display: flex;
  align-items: center;
  flex-flow: column nowrap;
  transition: opacity var(--motion-base) var(--ease-smooth);

  &.dimmed {
    opacity: 0.4;
  }

  h2 {
    margin: 0;
  }

  // The explainer `?` rides the question's last line rather than joining the
  // column. Its own 2.2rem tap target would inflate the caption pill's line
  // box, so the box is collapsed here and the touch area given back by
  // negative margin — the glyph sits on the text baseline, the pill keeps
  // the height it has without one.
  .subject-definition {
    height: 1em;
    margin: -0.55rem -0.4rem -0.55rem 0.2rem;
    vertical-align: baseline;
  }

  .counter,
  .progress {
    padding: 0.4rem 1.4rem;
  }

  // The endonym takes the stage on a card deck — the fanned cards behind it
  // count the names still to come, thinning as beats resolve
  .endonym-deck {
    position: relative;
    isolation: isolate;
    display: inline-block;

    // A tidy centered pile: each card below is a narrower sliver peeking out
    // under the one above. Slivers, not full cards — the pill is translucent,
    // so anything tucked underneath would show through it.
    .deck-card {
      top: calc(100% - 0.4rem + (var(--layer) - 1) * 0.35rem);
      left: 50%;
      width: calc(100% - var(--layer) * 1.6rem);
      height: 0.75rem;
      padding: 0;
      position: absolute;
      z-index: calc(-1 * var(--layer));
      transform: translateX(-50%);
    }

    .endonym-word {
      position: relative;
      z-index: 1;
      display: inline-block;
      padding: 0.5rem 1.8rem;
      font-size: 2.1rem;
    }

    // The country of birth leads with its flag: the prompt is a place, so the
    // flag carries it and the words only have to name it
    .origin-card {
      position: relative;
      z-index: 1;
      display: inline-flex;
      gap: 0.7rem;
      align-items: center;
      padding: 0.5rem 1.4rem;
      font-size: 1.5rem;

      .origin-flag {
        width: 2.4rem;
        height: 1.6rem;
        border-radius: 0.25rem;
        box-shadow: 0 0 0 1px ink(0.12);
      }
    }
  }
}

.corner-clock {
  --clock-size: 4.4rem;
  --clock-seconds-size: 1.5rem;

  margin: -0.8rem 0;
}

// Lives ride the prompt's corner row — the counter pill's own recipe (same
// vertical padding, inherited size), so the row lands on the counter's line
.hearts {
  padding: 0.4rem 1.2rem;

  .heart {
    color: flame();
    display: inline-block;
    margin-right: 0.2rem;

    &:last-child {
      margin-right: 0;
    }

    &.spent {
      opacity: 0.25;
    }

    // The spend, played: the heart swells full-strength, shudders, and only
    // then settles into its spent fade. Durations compose from the motion
    // tokens, so reduced motion collapses the whole beat to a blink.
    &.breaking {
      animation: heart-break calc(var(--motion-slow) * 1.5) var(--ease-out-expressive);
    }
  }
}

@keyframes heart-break {
  0% {
    opacity: 1;
    transform: scale(1);
  }
  18% {
    opacity: 1;
    transform: scale(1.45);
  }
  32% {
    opacity: 1;
    transform: scale(1.3) rotate(-14deg);
  }
  46% {
    transform: scale(1.3) rotate(12deg);
  }
  62% {
    transform: scale(1.18) rotate(-8deg);
  }
  100% {
    opacity: 0.25;
    transform: scale(1) rotate(0deg);
  }
}

.view-final-challenge > .result {
  flex: 0 1 auto;
  margin: 4rem 0 calc(1.2rem + var(--bottom-clearance));

  @media (max-height: $short) {
    margin-top: 1.2rem;
  }

  &.aside {
    max-width: 46%;
    align-self: flex-end;
    margin-right: 2.4rem;

    @media (max-width: $tablet-wide) {
      max-width: 100%;
      margin-top: auto;
      align-self: center;
      margin-right: 0;
    }
  }
}

// Stakes, not a fact. It takes its own rule to separate it from the teachable
// lines above — but only when there ARE lines above: as the body's first child it
// would otherwise draw a second hairline directly under .lesson's own, with an
// empty band between them.
.lives-line {
  display: block;
  opacity: 0.7;
  font-size: 0.85em;

  &:not(:first-child) {
    margin-top: 0.9rem;
    padding-top: 0.7rem;
    border-top: 0.1rem solid $hairline;
  }
}

.sunset-fade-leave-active {
  pointer-events: none;
  transition: opacity 0.9s var(--ease-smooth);
}

.sunset-fade-leave-to {
  opacity: 0;
}
</style>
