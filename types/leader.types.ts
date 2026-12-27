import type { MediaCredit } from '~~/lib/attribution'
import type { ISOCountryCode } from './geography.types'
import type { PolityCountry } from './polity.types'

export type LeaderRole = 'headOfState' | 'headOfGovernment'

export interface LeaderProfile extends MediaCredit {
  name: string
  /** Hold the same office equally: San Marino's second captain regent. */
  coHolders?: string[]
  image?: string
  description?: string
  office?: string
  party?: string
  bornYear?: number
  sinceYear?: number
}

export interface LeaderEntry extends LeaderProfile {
  /**
   * The day this term began (polity's `since`), when it is known to day
   * precision. Used by the country generator to decide whether a CIA
   * world-leaders page predates the current term.
   */
  sinceDate?: string
}

export type CountryLeaders = { [role in LeaderRole]?: LeaderEntry } & {
  /** Offices that exist and stand empty. An absent role NOT listed here is not a vacancy. */
  vacant?: LeaderRole[]
  /**
   * Which office actually runs the country, decided by polity.
   *
   * The alternative is guessing from the leader's TITLE, and the title does
   * not say: Egypt, Malaysia, Eswatini and Togo all have a president or
   * monarch alongside a prime minister, and the one who governs differs in
   * every case. `collective` is Switzerland, whose Federal Council governs as
   * a body and has no single leader to name.
   */
  executivePower?: PolityCountry['executive_power']
}

export type LeaderMapping = { [isoCode in ISOCountryCode]?: CountryLeaders }
