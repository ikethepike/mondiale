import { EMPIRES } from '~~/data/empires.gen'
import { empireDisplayName } from '~~/lib/empires'
import { PLACES } from '~~/data/places.gen'
import { RECOGNITION_TERRITORIES } from '~~/data/recognition.gen'
import { getChallengeDetails } from '~~/lib/challenges'
import { SWEEP_SETS, sweepUnclaimed } from '~~/lib/clean-sweep'
import { countryName } from '~~/lib/country'
import { motherTongueScope } from '~~/lib/language-rounds'
import { isChallengeOfType } from '~~/lib/rounds'
import { halveHeadline } from '~~/lib/halve'
import { starChartStars } from '~~/lib/star-chart'
import { terrainHeadline } from '~~/lib/terrain'
import { formatEventYear, timelineEvent } from '~~/lib/timeline'
import { sentenceCase } from '~~/lib/strings'
import { VINTAGE_REGION_NAMES } from '~~/types/vintage.types'
import {
  isTraversalChallenge,
  roundChallengeKind,
  type RoundChallenge,
} from '~~/types/challenges/traversal-challenge.type'

/**
 * One-line reveal headline for a group round — shared by the score view and
 * the board's round-history drawer.
 */
export const roundChallengeHeadline = (challenge: RoundChallenge | undefined): string => {
  if (!challenge) return ''
  switch (roundChallengeKind(challenge)) {
    case 'traversal': {
      if (!isTraversalChallenge(challenge)) return ''
      return challenge.corridor
        ? `Link ${countryName(challenge.start)} to ${countryName(challenge.target)} — ${challenge.corridor.name} only`
        : `Link ${countryName(challenge.start)} to ${countryName(challenge.target)}`
    }
    case 'neighbour-blitz':
      return '_type' in challenge && challenge._type === 'neighbour-blitz-challenge'
        ? `Name ${countryName(challenge.country)}'s neighbours`
        : ''
    case 'silhouette':
      return '_type' in challenge && challenge._type === 'silhouette-challenge'
        ? `Whose outline is this? It was ${countryName(challenge.country)}`
        : ''
    case 'anthem-buzz':
      return '_type' in challenge && challenge._type === 'anthem-buzz-challenge'
        ? `Whose anthem was that? It was ${countryName(challenge.country)}`
        : ''
    case 'tongue-buzz':
      return '_type' in challenge && challenge._type === 'tongue-buzz-challenge'
        ? `That was ${challenge.language} — spoken in ${challenge.countries.length} countries${challenge.scope ? ` ${motherTongueScope(challenge)}` : ''}`
        : ''
    case 'hot-cold':
      return '_type' in challenge && challenge._type === 'hot-cold-challenge'
        ? `The mystery country was ${countryName(challenge.country)}`
        : ''
    case 'sketch':
      return '_type' in challenge && challenge._type === 'sketch-challenge'
        ? `Draw ${countryName(challenge.country)}`
        : ''
    case 'stat-detective':
      return '_type' in challenge && challenge._type === 'stat-detective-challenge'
        ? `The numbers belonged to ${countryName(challenge.country)}`
        : ''
    case 'unmask':
      return isChallengeOfType(challenge, 'unmask-challenge')
        ? `A leader's file, ${challenge.rungs.length} rungs deep`
        : ''
    case 'two-truths':
      return '_type' in challenge && challenge._type === 'two-truths-challenge'
        ? `${challenge.cards.length} claims about ${countryName(challenge.country)}`
        : ''
    case 'lay-of-the-land':
      return '_type' in challenge && challenge._type === 'water-blitz-challenge'
        ? terrainHeadline(challenge)
        : ''
    case 'name-that-water':
      return '_type' in challenge && challenge._type === 'name-water-challenge'
        ? `It was the ${challenge.featureName}`
        : ''
    case 'capital-guess':
      return '_type' in challenge && challenge._type === 'capital-guess-challenge'
        ? `That skyline was ${countryName(challenge.country)}'s capital`
        : ''
    case 'ground-plan':
      return '_type' in challenge && challenge._type === 'ground-plan-challenge'
        ? `Those streets were ${challenge.city}`
        : ''
    case 'flashpoint':
      return '_type' in challenge && challenge._type === 'flashpoint-challenge'
        ? `Those flashpoints were ${countryName(challenge.country)}'s`
        : ''
    case 'flag-palette':
      return '_type' in challenge && challenge._type === 'flag-palette-challenge'
        ? `Those colours fly for ${countryName(challenge.country)}`
        : ''
    case 'government': {
      if (!isChallengeOfType(challenge, 'government-challenge')) return ''
      const chamber = challenge.chamber ?? 'parliament'
      return `The ${countryName(challenge.country)} ${chamber}`
    }
    case 'star-chart': {
      if (!isChallengeOfType(challenge, 'star-chart-challenge')) return ''
      const names = starChartStars(challenge).map(star => star.name)
      return names.length ? `The stars were ${names.join(', ')}` : 'The star chart round'
    }
    case 'terra-incognita': {
      if (!isChallengeOfType(challenge, 'terra-incognita-challenge')) return ''
      const count = challenge.vanishings.length
      return `The atlas lost ${count} ${count === 1 ? 'country' : 'countries'}`
    }
    case 'mother-tongue':
      // The scope only earns its words on a regional board; on a world board
      // "in the world" is what the line already meant.
      return '_type' in challenge && challenge._type === 'mother-tongue-challenge'
        ? `${challenge.language} — spoken in ${challenge.countries.length} countries${challenge.scope ? ` ${motherTongueScope(challenge)}` : ''}`
        : ''
    case 'ghost-state':
      return '_type' in challenge && challenge._type === 'ghost-state-challenge'
        ? `${RECOGNITION_TERRITORIES[challenge.territoryId]?.name ?? 'A ghost state'} — claimed by ${countryName(challenge.parent)}`
        : ''
    case 'no-mans-land': {
      if (!('_type' in challenge) || challenge._type !== 'no-mans-land-challenge') return ''
      const territory = RECOGNITION_TERRITORIES[challenge.territoryId]?.name ?? 'A no man’s land'
      const count = challenge.claimants.length
      return count === 0
        ? `${territory} — claimed by no one at all`
        : `${territory} — claimed by ${count} ${count === 1 ? 'country' : 'countries'}`
    }
    case 'pin-landmark':
      return '_type' in challenge && challenge._type === 'pin-landmark-challenge'
        ? `The landmark was ${PLACES[challenge.slug]?.name ?? 'a mystery'}`
        : ''
    case 'empire': {
      if (!('_type' in challenge) || challenge._type !== 'empire-challenge') return ''
      const name = EMPIRES[challenge.empireId]?.name
      const display = name ? empireDisplayName(name) : 'an empire'
      return `${sentenceCase(display)} — greatest extent, ${formatEventYear(challenge.peakYear)}`
    }
    case 'timeline': {
      if (!('_type' in challenge) || challenge._type !== 'timeline-challenge') return ''
      const placed = challenge.state.placed
      const first = timelineEvent(placed[0])
      const last = timelineEvent(placed[placed.length - 1])
      return first && last && placed.length > 1
        ? `The timeline ran from ${formatEventYear(first.year)} to ${formatEventYear(last.year)}`
        : 'The timeline round'
    }
    case 'clean-sweep': {
      if (!('_type' in challenge) || challenge._type !== 'clean-sweep-challenge') return ''
      const label = SWEEP_SETS[challenge.setId]?.label ?? 'the board'
      const taken = challenge.members.length - sweepUnclaimed(challenge).length
      return `${sentenceCase(label)} — the table took ${taken} of ${challenge.members.length}`
    }
    case 'unique-or-bust':
      return '_type' in challenge && challenge._type === 'unique-or-bust-challenge'
        ? `Letter ${challenge.letter} — only unshared answers paid`
        : ''
    case 'halve':
      return isChallengeOfType(challenge, 'halve-challenge') ? halveHeadline(challenge) : ''
    case 'vintage': {
      if (!isChallengeOfType(challenge, 'vintage-challenge')) return ''
      return `An old map of ${VINTAGE_REGION_NAMES[challenge.region]}`
    }
    case 'pyramid-scheme': {
      // A round dealt before the redesign carries `countries[]` and no subject.
      if (!isChallengeOfType(challenge, 'pyramid-scheme-challenge') || !challenge.country) return ''
      return `That age pyramid was ${countryName(challenge.country)}'s`
    }
    case 'manhunt': {
      if (!('_type' in challenge) || challenge._type !== 'manhunt-challenge') return ''
      const outcome = challenge.state.outcome
      if (outcome?.kind === 'captured') {
        return `The despot was cornered in ${countryName(outcome.country)} on beat ${outcome.hop}`
      }
      if (outcome?.kind === 'escaped') {
        return `The despot escaped after ${challenge.turnCount} beats on the run`
      }
      return 'The hunt for the despot'
    }
    default:
      return 'id' in challenge ? (getChallengeDetails(challenge.id)?.phrasing ?? '') : ''
  }
}
