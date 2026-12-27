/** A point in map space and its weight within its own country: [x, y, weight]. */
export type SpreadPoint = [number, number, number]

/** Where one country's people and its land sit, for splitting its totals. */
export interface CountrySpread {
  towns: SpreadPoint[]
  land: SpreadPoint[]
}
