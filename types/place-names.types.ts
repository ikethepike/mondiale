import type { ISOCountryCode } from './geography.types'

/** One place as a typed-answer register holds it. */
export interface PlaceNames {
  name: string
  /** Other real names — each files the place under its own letter. */
  known: string[]
  /** Looser spellings: matched, never displayed or filed. */
  alt: string[]
}

/** A city over a million — inside its limits or across its metro area. */
export interface MillionCity extends PlaceNames {
  country: ISOCountryCode
}
