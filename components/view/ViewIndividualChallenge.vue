<template>
  <div v-if="challenge" class="individual-challenge challenge-shell">
    <Interstitial
      v-if="showInterstitial"
      :title="interstitialTitle"
      :stakes="'Answer correctly to leap ahead. Miss, and you stop here and lose your remaining steps.'"
      @done="showInterstitial = false"
    />
    <ChallengePrompt
      v-else
      ref="promptHost"
      :attributions="promptSources"
      :attribution-credit="promptCredit"
      :class="{ 'on-verdict': verdictShown }"
      :compact="!verdictShown && GATE_VIEWS[variant].compactPrompt"
    >
      <Transition name="caption" mode="out-in">
        <div v-if="!verdictShown" key="question" class="question">
          <!-- One component per variant (components/challenge/individual).
               The shell is keyed on the gate's subject, so a new gate is a
               new mount and its clocks, hints and counters start fresh. -->
          <component :is="GATE_VIEWS[variant].component" :challenge="challenge" />
        </div>
        <ChallengeResult
          v-else-if="status"
          key="result"
          class="result"
          :status="status"
          :incorrect-message="incorrectMessage"
          :wide="reveal?.wide"
        >
          <component :is="reveal.component" v-if="reveal" v-bind="reveal.props" />
          <span v-else-if="gateLesson">{{ gateLesson }}</span>
          <!-- A browsable reveal (a storied record, a ledger of charts) holds the walk
               until the reader is done — or the browse cap. The beat is solo,
               so Continue delays nobody else. -->
          <div
            v-if="browseReveal && !gameStore.watching && holdUntil !== undefined"
            class="browse-continue"
          >
            <BrowseContinue :seconds-left="browseSecondsLeft" @continue="finishBeat" />
          </div>
        </ChallengeResult>
      </Transition>
    </ChallengePrompt>

    <!-- Teleport anchors for the chrome that cannot live inside the prompt
         column: the wide-screen side stage, and the typed console. A typed
         gate's console must stand in the shell footer per the layer contract —
         mid-column it falls under the software keyboard and iOS chases the
         caret on every keystroke. Which variants use them is declared in the
         dispatch table, so `.suggest-berth`'s downward reserve is only paid
         for by gates that actually type. The anchors render before the gate
         mounts (the gate teleports from its own onMounted). A dealt `options`
         table means the variant answers on cards this difficulty, so the
         typed footer (and its berth) isn't paid for (far-flung below hard). -->
    <div v-if="GATE_VIEWS[variant].sideStage" v-show="!verdictShown" id="gate-aside" />
    <!-- A dealt `options` table means the variant answers on CARDS in this
         footer instead of typing (far-flung below hard) — same berth, so the
         camera still frames the subject in the band above, but no
         suggest-berth: cards never open a downward list. -->
    <footer
      v-if="GATE_VIEWS[variant].typedConsole || GATE_VIEWS[variant].cardOptions"
      v-show="!verdictShown && (GATE_VIEWS[variant].typedConsole || isPhone)"
      id="gate-footer"
      ref="gateFooter"
      :class="{
        'suggest-berth':
          GATE_VIEWS[variant].typedConsole &&
          !challenge?.options &&
          (GATE_VIEWS[variant].suggestions !== false ||
            (GATE_VIEWS[variant].easySuggestions && isEasy)),
      }"
    />

    <ChallengeTimerRadial
      v-if="cornerClock"
      class="corner-clock"
      :value="cornerClock.value"
      :total="cornerClock.total"
    />
  </div>
</template>
<script lang="ts" setup>
import BrowseContinue from '~/components/challenge/BrowseContinue.vue'
import ChallengeTimerRadial from '~/components/challenge/ChallengeTimerRadial.vue'
import ChallengePrompt from '~/components/challenge/ChallengePrompt.vue'
import { GATE_VIEWS, gateRevealFor } from '~/components/challenge/individual/dispatch'
import ChallengeResult from '~/components/feedback/ChallengeResult.vue'
import Interstitial from '~/components/feedback/Interstitial.vue'
import { BORDERS } from '~~/data/borders.gen'
import {
  attributionFor,
  datasetAttribution,
  mediaCreditLine,
  trendAttribution,
  type Attribution,
} from '~~/lib/attribution'
import { getChallengeDetails } from '~~/lib/challenges'
import { countryName, getCountry } from '~~/lib/country'
import {
  governingParty,
  logoPoliticsPrompt,
  partiesOf,
  partySpectrum,
  RULERS_PROMPT,
  SPECTRUM_LABELS,
} from '~~/lib/parties'
import { duelMissLine } from '~~/lib/gate-steps'
import { TRENDS } from '~~/lib/trends-data'
import { leaderNames, politicalLeader } from '~~/lib/leaders'
import { spokenLanguages } from '~~/lib/language-rounds'
import { gateClockFor } from '~~/lib/gate-timing'
import { GATE_CAP_WARNING_SECONDS } from '~~/lib/round-beats'
import { countriesSpending, currencyName } from '~~/lib/currency'
import { useClientEvents } from '~~/lib/events/client-side'
import { BERTH_GAP_PX, claimMapBerth } from '~~/lib/map-berth'
import { useFooterBerth } from '~~/lib/use-footer-berth'
import { formatAmount } from '~~/lib/number'
import { listJoin, withArticle } from '~~/lib/strings'
import { useDeadlineClock } from '~~/lib/use-deadline-clock'
import { provideGateChallenge } from '~~/lib/use-gate-challenge'
import { useIsPhone } from '~~/lib/use-viewport'
import { processReplacements } from '~~/lib/values'
import { REGION_LABELS } from '~~/lib/variant'

const { gameStore, clearBoard } = useClientEvents()

const {
  challenge,
  variant,
  country,
  status,
  verdictShown,
  isEasy,
  submittedISOCode,
  submittedCountry,
  showInterstitial,
  missNote,
  timedOut,
  gateSteps,
  atlasChain,
  atlasSpellings,
  browseReveal,
  holdUntil,
  finishBeat,
  deadline,
} = provideGateChallenge()

// The browsable reveal's countdown: the server's hold, which Continue beats.
const { secondsOnClock: browseSecondsLeft } = useDeadlineClock(() => holdUntil.value)

const { secondsOnClock: secondsToDeadline } = useDeadlineClock(() => deadline.value)
/** A map gate's own clock, or the last stretch before an untimed gate's cap. */
const cornerClock = computed(() => {
  if (showInterstitial.value || status.value || deadline.value === undefined) return undefined
  const clock = gateClockFor(variant.value)
  if (clock && !GATE_VIEWS[variant.value].mapAnswer) return undefined
  if (!clock && secondsToDeadline.value > GATE_CAP_WARNING_SECONDS) return undefined
  const total = clock?.seconds ?? GATE_CAP_WARNING_SECONDS
  return { value: Math.min(total, secondsToDeadline.value), total }
})

const details = computed(() =>
  challenge.value ? getChallengeDetails(challenge.value.id) : undefined
)

// The typed console stands in this footer, so the camera has to frame its
// subject in the band ABOVE it — and keep doing so as the software keyboard
// grows the footer's padding. `useFooterBerth` owns that (ResizeObserver on the
// border box); the four typed gates had no bottom reservation at all before.
// Its own claim key, because the berth registry lets the prompt hold the top
// band at the same time.
const gateFooter = ref<HTMLElement>()
useFooterBerth(gateFooter, 'individual-challenge-footer')

// The flag gate's hero card floats over the map; on phones the world-fit
// camera parks the subject band right beneath it. Measure the prompt and
// hand the camera a berth so the world drops into the clear space instead.
const promptHost = ref<InstanceType<typeof ChallengePrompt>>()
const isPhone = useIsPhone()
const BERTH_KEY = 'individual-challenge-prompt'
// The claim below lands a tick late; without the latch a claim queued just
// before unmount would re-register AFTER the release and haunt the next
// round's camera as an ownerless top berth.
let berthClosed = false
onBeforeUnmount(() => {
  berthClosed = true
  claimMapBerth(gameStore, BERTH_KEY, undefined)
})
const placeMapBerth = () => {
  if (!isPhone.value || variant.value !== 'find' || challenge.value?.id !== 'flag') {
    claimMapBerth(gameStore, BERTH_KEY, undefined)
    return
  }
  nextTick(() => {
    if (berthClosed) return
    const prompt = promptHost.value?.$el as HTMLElement | undefined
    const bottom = prompt?.getBoundingClientRect().bottom
    claimMapBerth(
      gameStore,
      BERTH_KEY,
      bottom ? { top: Math.round(bottom) + BERTH_GAP_PX, bottom: 24 } : undefined
    )
  })
}
watch([variant, () => challenge.value?.id, isPhone, showInterstitial], placeMapBerth, {
  immediate: true,
})

/**
 * The credit for the ONE image a gate puts on screen, beside the dataset line.
 *
 * 144 party logos ship under CC BY / CC BY-SA, which oblige us to name the
 * author. The generator captures `credit`/`license` per logo and the payloads
 * carry them, but both variants credited only the dataset — the attribution
 * was collected and dropped on the floor.
 *
 * Rulers waits for the answer: the impostor's credit names the party wearing
 * the wrong logo, which would give the round away.
 */
const promptCredit = computed<string | undefined>(() => {
  const active = challenge.value
  if (!active) return undefined
  if (variant.value === 'logo-politics') return mediaCreditLine(active.partyLogo)
  if (variant.value === 'rulers' && status.value) {
    return mediaCreditLine(active.rulers?.impostor)
  }
  return undefined
})

/** The gate's provenance, per variant. Photo variants credit on the photo
 *  frame itself (PhotoOptionChallenge), so the prompt stays quiet there. */
const promptSources = computed<Attribution[] | undefined>(() => {
  const active = challenge.value
  if (!active) return undefined
  switch (variant.value) {
    case 'find':
      return active.id === 'government.leader'
        ? datasetAttribution('leaders')
        : [attributionFor('flag')]
    case 'flag-pick':
    case 'flag-twins':
      return [attributionFor('flag')]
    case 'border-detective':
      return datasetAttribution('borders')
    case 'zoom-out':
    case 'outline-reveal':
    case 'errata':
      return datasetAttribution('map')
    case 'money-match':
      return datasetAttribution('currencies')
    case 'odd-one-out':
    case 'rosetta':
    case 'atlas':
      return datasetAttribution('countries')
    case 'logo-politics':
    case 'rulers':
      return datasetAttribution('parties')
    case 'higher-lower':
      return active.higherLower ? [attributionFor(active.higherLower.accessorId)] : undefined
    case 'trend-duel': {
      const metric = active.trendDuels?.[0]?.metric
      return metric ? [trendAttribution(metric)] : undefined
    }
    case 'trajectory-match':
      return active.trajectory ? [trendAttribution(active.trajectory.metric)] : undefined
    case 'scriptorium':
      // Seeded samples are editorial; every borrowed one is an anthem wall.
      return datasetAttribution('anthem-lyrics')
    case 'chronicle':
      return datasetAttribution('events')
    case 'far-flung':
      return datasetAttribution('far-flung')
    default:
      return undefined
  }
})

const interstitialTitle = computed(() => {
  const active = challenge.value
  if (!active) return 'Challenge!'
  switch (variant.value) {
    case 'flag-pick':
      return `Which flag belongs to ${countryName(active.country)}?`
    case 'flag-twins':
      return `Spot ${countryName(active.country)} among its palette twins`
    case 'border-detective':
      return 'Name the country these neighbours surround'
    case 'money-match':
      return 'Which country spends this currency?'
    case 'zoom-out':
      return 'Name the country before the map zooms out'
    case 'capital-match':
      return "Which country's capital is this?"
    case 'landmark-quiz':
      return 'Which country is this landmark in?'
    case 'odd-one-out':
      return active.oddOneOut?.propertyLabel ?? 'Find the odd one out'
    case 'logo-politics':
      return logoPoliticsPrompt(active.partyLogo?.ask, countryName(active.country))
    case 'higher-lower': {
      const duels = active.higherLower?.pairs.length ?? 0
      return `Win ${duels === 2 ? 'both duels' : `all ${duels} duels`}: which country ranks higher?`
    }
    case 'trend-duel':
      return `Win all ${active.trendDuels?.length ?? 0} duels: whose stat is rising, whose is falling?`
    case 'trajectory-match':
      return 'One chart, one country — whose trajectory is this?'
    case 'outline-reveal':
      return 'Name the country before its border finishes drawing itself'
    case 'leader-portrait':
      return 'Whose leader is this?'
    case 'errata':
      return 'One of these countries is wearing the wrong name'
    case 'rosetta':
      return 'Finish the pair — the first one shows you the link'
    case 'atlas':
      return 'Chain countries — each begins where the last one ended'
    case 'scriptorium':
      return 'One language wrote this — name a country that speaks it'
    case 'chronicle':
      return `Put ${countryName(active.country)}'s history in order`
    case 'far-flung':
      return 'A far-flung piece of a country — whose is it?'
    case 'rulers':
      return RULERS_PROMPT
    default:
      return processReplacements(details.value?.phrasing || '', active.country)
  }
})

// --- Result beat ---------------------------------------------------------------
const reveal = computed(() => {
  const active = challenge.value
  if (!active || !status.value) return undefined
  return gateRevealFor(variant.value, {
    challenge: active,
    submittedISOCode: submittedISOCode.value,
    gateSteps: gateSteps.value,
    atlasChain: atlasChain.value,
    atlasSpellings: atlasSpellings.value,
  })
})

const incorrectMessage = computed(() => {
  // A miss line only the variant could phrase ("Norway ranks higher"), set by
  // the gate before it submitted.
  if (missNote.value) return missNote.value
  const active = challenge.value
  // A timeout submits a token the grader must reject (`wrongTokenFor`), so the
  // submitted ISO is filler, not a choice. Reading it back named a country the
  // player never touched — "Sorry, you pressed: Switzerland" on a gate they
  // simply ran out of time on. Every branch below that names the pick is wrong
  // in that case, so the timeout answers for all of them.
  if (timedOut.value) return 'Time ran out.'
  const picked = submittedCountry.value
  switch (variant.value) {
    case 'flag-pick':
      return picked ? `That flag belongs to ${withArticle(countryName(picked))}` : 'Not that flag.'
    case 'flag-twins':
      return picked ? `That's ${withArticle(countryName(picked))} — a close twin` : 'Not that one.'
    case 'border-detective':
      return active ? `It was ${withArticle(countryName(active.country))}` : 'Not quite.'
    case 'money-match':
      return active
        ? `That's the ${currencyName(getCountry(active.country).currency)} (${getCountry(active.country).currency})`
        : 'Not quite.'
    case 'zoom-out':
      return active ? `It was ${withArticle(countryName(active.country))}` : 'Not quite.'
    case 'capital-match':
      return active
        ? `That's ${getCountry(active.country).geography.capital.name}, ${countryName(active.country)}`
        : 'Not quite.'
    case 'landmark-quiz':
      // The dossier below carries the landmark's name and story.
      return active ? `It's in ${withArticle(countryName(active.country))}` : 'Not quite.'
    case 'odd-one-out':
      return active
        ? `The odd one out was ${withArticle(countryName(active.country))}`
        : 'Not quite.'
    case 'higher-lower':
    case 'trend-duel':
      return (active && duelMissLine(active, gateSteps.value, TRENDS)) ?? 'Not quite.'
    case 'logo-politics':
      // Only the origin ask is answered with a country; the others submit filler.
      if (active?.partyLogo?.ask === 'ruling') {
        return `They ${active.partyLogo.rules ? 'do' : 'don’t'} govern ${withArticle(countryName(active.country))}`
      }
      if (active?.partyLogo?.ask === 'spectrum') {
        const { band } = active.partyLogo
        return band ? `The answer was ${SPECTRUM_LABELS[band]}` : 'Not quite.'
      }
      return picked ? `That's a party of ${withArticle(countryName(picked))}` : 'Not that one.'
    case 'trajectory-match':
      return active
        ? `That trajectory belongs to ${withArticle(countryName(active.country))}`
        : 'Time ran out.'
    case 'outline-reveal':
      return active
        ? `That border belongs to ${withArticle(countryName(active.country))}`
        : 'Time ran out.'
    case 'leader-portrait':
      return active?.portrait
        ? `That's ${active.portrait.name} — ${countryName(active.country)}'s leader`
        : 'Not quite.'
    case 'errata':
      // The reveal below restores the whole lineup, culprits marked.
      return 'Not the misprint.'
    case 'rosetta':
      return active ? `The pair was ${countryName(active.country)}` : 'Time ran out.'
    case 'atlas':
      // The gate always phrases its own missNote; this is the safety line.
      return 'The chain broke.'
    case 'scriptorium':
      // Language-framed, never script-framed: Eritrea writes Geʽez too, but
      // an Amharic deal is asking for Amharic's countries.
      return picked ? `It isn't spoken in ${countryName(picked)}` : 'Time ran out.'
    case 'chronicle':
      // The reveal below sets the record straight, year by year.
      return 'History disagrees.'
    case 'far-flung':
      return active
        ? `That piece belongs to ${withArticle(countryName(active.country))}`
        : 'Time ran out.'
    case 'rulers': {
      const rulers = active?.rulers
      if (!rulers || !active) return 'Not quite.'
      return `${rulers.impostor.name} does not govern ${countryName(active.country)} — ${
        rulers.governing.name
      } does`
    }
    default:
      // Currency find gate: name what the pressed country actually spends —
      // clearer than the reveal zoom alone, since shared currencies mean the
      // dealt subject isn't the only right answer.
      if (active?.id === 'currency' && picked?.currency) {
        return `${countryName(picked)} spends the ${currencyName(picked.currency)}`
      }
      return picked ? `Sorry, you pressed: ${countryName(picked)}` : 'Not quite.'
  }
})

/**
 * The teachable moment for gates without a bespoke reveal card — a factual
 * line about the answer, shown on wins and losses alike (the verdict line
 * above already handles "you picked X").
 */
const gateLesson = computed(() => {
  const active = challenge.value
  const answer = country.value
  if (!active || !answer || !status.value) return undefined
  switch (variant.value) {
    case 'rulers': {
      const rulers = active.rulers
      if (!rulers) return undefined
      const governing = governingParty(active.country)
      const leader = politicalLeader(active.country)
      // Everything worth knowing about the party that DOES govern there: who
      // leads it, where it sits, and which European family it keeps.
      const band = governing ? partySpectrum(governing) : undefined
      const facts = [
        leader ? `led by ${leaderNames(leader)}` : undefined,
        band ? `${band} on the spectrum` : undefined,
        governing?.groupings?.[0],
      ].filter((fact): fact is string => !!fact)
      if (!facts.length) return `${rulers.governing.name} governs ${countryName(active.country)}.`
      return `${rulers.governing.name} governs ${countryName(active.country)} — ${listJoin(facts)}.`
    }
    case 'flag-twins': {
      const palette = answer.identity.simplifiedColors
      if (!palette.length) return undefined
      return `All ${active.options?.length ?? 4} flags fly ${palette.join(' + ')} — the emblem and layout are the tell.`
    }
    case 'border-detective': {
      const neighbours = BORDERS[active.country] ?? []
      if (!neighbours.length) return undefined
      const shown = active.neighbours?.length ?? 0
      const roster = listJoin(neighbours.map(isoCode => countryName(isoCode)))
      const benched = neighbours.length - shown
      return `${countryName(answer)} borders ${neighbours.length}: ${roster}${
        benched > 0 ? ` — the ring showed ${shown} of them` : ''
      }.`
    }
    case 'money-match': {
      const code = answer.currency
      if (!code) return undefined
      const spenders = countriesSpending(code)
      return spenders.length > 1
        ? `The ${currencyName(code)} is legal tender in ${spenders.length} countries — any of them counted.`
        : `The ${currencyName(code)} is ${countryName(answer)}'s own.`
    }
    // The logo stood alone as the question; naming it is the lesson.
    case 'logo-politics': {
      const party = active.partyLogo
      if (!party) return undefined
      const spectrum = partiesOf(active.country).find(entry => entry.name === party.name)
      const band = spectrum ? partySpectrum(spectrum) : undefined
      const lesson = band
        ? `That's ${party.name} — a ${band} party in ${countryName(answer)}.`
        : `That's ${party.name}, a party in ${countryName(answer)}.`
      return party.ask === 'ruling'
        ? `${lesson} It ${party.rules ? 'governs' : 'does not govern'} there.`
        : lesson
    }
    case 'odd-one-out': {
      const shared = active.oddOneOut
      if (!shared?.kind || !shared.value) return undefined
      switch (shared.kind) {
        case 'region':
          return `${countryName(answer)} is in ${REGION_LABELS[answer.region]} — the other three are in ${shared.value}.`
        case 'language': {
          const spoken = listJoin([...spokenLanguages(answer.isoCode)].slice(0, 3))
          return spoken
            ? `${countryName(answer)} speaks ${spoken} — the other three share ${shared.value}.`
            : `${countryName(answer)} doesn't speak ${shared.value}.`
        }
        case 'organization':
          return `${countryName(answer)} isn't a member of ${shared.value} — the other three are.`
        case 'party-family': {
          const governing = governingParty(answer.isoCode)
          return governing
            ? `${countryName(answer)} is governed by ${governing.name} — the other three are governed by a party of the ${shared.value} family.`
            : `${countryName(answer)} isn't governed by a party of the ${shared.value} family — the other three are.`
        }
      }
      return undefined
    }
    case 'zoom-out':
    case 'outline-reveal': {
      const neighbourCount = BORDERS[active.country]?.length ?? 0
      const facts = [
        answer.geography.area.total ? formatAmount(answer.geography.area.total) : undefined,
        neighbourCount
          ? `${neighbourCount} ${neighbourCount === 1 ? 'neighbour' : 'neighbours'}`
          : 'no land neighbours',
        REGION_LABELS[answer.region],
      ].filter(Boolean)
      return `${countryName(answer)} — ${facts.join(' · ')}`
    }
    case 'find': {
      // A shared currency takes any spender, so a right answer is described as
      // given — the dealt subject is only one of the countries that counted.
      const subject =
        status.value === 'correct' && submittedCountry.value ? submittedCountry.value : answer
      const facts = [
        subject.geography.capital.name ? `capital ${subject.geography.capital.name}` : undefined,
        REGION_LABELS[subject.region],
        subject.people.population ? formatAmount(subject.people.population) : undefined,
      ].filter(Boolean)
      return facts.length ? `${countryName(subject)} — ${facts.join(' · ')}` : undefined
    }
    default:
      return undefined
  }
})

const mapIsScenery = computed(() => {
  const { typedConsole, mapAnswer } = GATE_VIEWS[variant.value]
  return !typedConsole && !mapAnswer
})

onBeforeMount(() => {
  // Clear out our global state — each gate view then sets what it needs
  // (solo for the shape mysteries, labels and focus for errata).
  clearBoard()
  if (mapIsScenery.value && !status.value) gameStore.map.solo = true
})
watch(status, landed => {
  if (landed && mapIsScenery.value) gameStore.map.solo = false
})
onBeforeUnmount(clearBoard)
</script>
<style lang="scss" scoped>
@use '~/assets/scss/rules/breakpoints' as *;
header {
  position: absolute;
  justify-content: center;
  // The gate column has to resolve INSIDE the viewport. `max-height` on the
  // question alone measured the prompt's own padding OUT of the cap, so a tall
  // gate (chronicle's five cards) hung its tail past the fold, where
  // .main-board's overflow: hidden clips it — the lock row, button and clock
  // included, with no way to scroll to them. Capping the border box here and
  // opening the shrink chain below lets the gate's own giver take the squeeze.
  //
  // The console band is the floor, not the viewport's foot: the typed footer
  // stands against the shell's bottom edge and its padding already carries the
  // software keyboard's inset, so subtracting its measured height
  // (--footer-band, lib/use-footer-berth.ts) leaves exactly the clear band
  // above the console. Capped at the whole viewport instead, a tall gate — the
  // scriptorium's page — grew straight THROUGH the console and on under the
  // keyboard, where the question was neither readable nor reachable.
  display: flex;
  max-height: calc(var(--viewport-height) - var(--footer-band, 0px));
  flex-flow: column nowrap;
}

header :deep(.prompt) {
  min-height: 0;
  max-height: 100%;
}

// With the prompt header absolute, the typed gates' footer is the shell's
// only in-flow child — space-between alone would park it at the top.
footer {
  margin-top: auto;
}

header .question,
header .result {
  gap: 1rem;
  width: 100%;
  display: flex;
  align-items: center;
  flex-flow: column nowrap;
  // Fallback: scroll to the options if a tall hero + cards overflow. A gate
  // with a giver of its own (chronicle's board) never reaches this — it
  // absorbs the squeeze internally and keeps its footer rows on screen.
  min-height: 0;
  overflow-y: auto;
}

// The round is resolved — nothing behind the reveal needs taps, and the
// scroll container must take touches itself under .main-board's
// pointer-events: none. The play-state .question stays pass-through so
// map-tap variants keep working.
header .result {
  // Centred, an overflowing reveal puts its own top above the scroll origin.
  justify-content: safe center;
  pointer-events: auto;
  overscroll-behavior: contain;
}

.corner-clock {
  --clock-size: 5.2rem;
  --clock-seconds-size: 1.7rem;
  right: calc(1.6rem + var(--safe-right));
  bottom: max(calc(1.6rem + var(--bottom-clearance)), calc(var(--footer-band, 0px) + 0.8rem));
  z-index: 3;
  position: absolute;
  pointer-events: none;
}

// The browsable reveal's exit, docked under the record; the shared button
// owns its own width discipline.
.browse-continue {
  display: flex;
  bottom: 0;
  z-index: 7;
  margin-top: 1.2rem;
  position: sticky;
  justify-content: center;
}

// The provenance ⓘ hangs off the prompt's true corner (top:0 right:0), which
// in this shell rides the verdict card's border radius — half on the card,
// half off, and its opened panel with it. Tuck it inside the card's head
// padding instead.
header.on-verdict :deep(.prompt .prompt-corner) {
  top: 1.1rem;
  right: 1.2rem;
}

header.on-verdict :deep(.prompt.has-source .verdict) {
  padding-right: 5.2rem;
}
</style>
