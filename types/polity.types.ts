import type { SeatStanding } from './party.types'

/**
 * polity's published shape at schema major 2, as `/v2/openapi.json` states it —
 * the parts this app reads. Only the generators touch these; the app reads what
 * they write (`leader.types.ts`, `party.types.ts`).
 */

export type PolityOffice = 'head_of_state' | 'head_of_government'

export interface PolityEntity {
  qid: string
  label?: string
}

export interface PolityImage {
  file: string
  url: string
  host: 'commons' | 'wikipedia'
  license?: string
  non_free: boolean
  restrictions?: string[]
  credit?: string
}

export interface PolityOfficeHolder {
  /** `qid` is absent when the name links to no identifiable person. */
  person: { qid?: string; label?: string }
  name: string
  /** The name is current, but the record's dates, party and portrait were the predecessor's. */
  superseded?: boolean
  /** Hold the same office equally — never deputies, never rivals. */
  co_holders?: { name: string; qid?: string }[]
  office?: PolityEntity
  party: PolityEntity | null
  since?: string
  born_year?: number
  description?: string
  portrait?: PolityImage
}

export interface PolityParty {
  entity: PolityEntity
  name: string
  endonym?: string
  abbreviation?: string
  kind: 'party' | 'electoral_alliance' | 'parliamentary_group' | 'independents' | 'residual'
  alignment?: 'left' | 'centre_left' | 'centre' | 'centre_right' | 'right'
  alignment_raw?: string
  ideologies: PolityEntity[]
  groupings: PolityEntity[]
  members?: PolityEntity[]
  colors: string[]
  founded_year?: number
  logo?: PolityImage
}

export interface PolitySeating {
  party: string | null
  name: string
  seats: number
  share: number
  standing: SeatStanding
  alliance?: string
  /** Whose the row's own `seats` are. Detail — adding these counts people twice. */
  members?: { name: string; seats: number; qid?: string }[]
}

export interface PolityChamber {
  role: 'unicameral' | 'lower' | 'upper'
  name: string
  name_local?: string
  seats_total: number
  /** Empty where the source has no breakdown, which is not a chamber of nobody. */
  composition: PolitySeating[]
  last_election?: string
}

export interface PolityLegislature {
  state: 'suspended' | 'unresolved'
  ended?: string
  replaced_by?: PolityEntity
}

export interface PolityCountry {
  iso: string
  name: string
  /** Null is a vacancy only when `vacant_offices` says so. */
  head_of_state: PolityOfficeHolder | null
  head_of_government: PolityOfficeHolder | null
  vacant_offices?: PolityOffice[]
  executive_power: PolityOffice | 'collective'
  parties: { [qid: string]: PolityParty }
  /** Empty when `legislature.state` is `unresolved`. */
  chambers: PolityChamber[]
  /** Present only while no legislature is sitting. */
  legislature?: PolityLegislature
}

export interface PolityDataset {
  schema_version: string
  generated_at: string
  countries: { [iso: string]: PolityCountry }
}
