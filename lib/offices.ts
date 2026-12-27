import type { LeaderRole } from '~~/types/leader.types'
import type { PolityCountry } from '~~/types/polity.types'

export const LEADER_ROLES = ['headOfState', 'headOfGovernment'] as const satisfies LeaderRole[]

export const ROLE_BY_OFFICE: {
  [office in PolityCountry['executive_power']]: LeaderRole | undefined
} = {
  head_of_state: 'headOfState',
  head_of_government: 'headOfGovernment',
  collective: undefined,
}

export type OfficeState = 'held' | 'vacant' | 'unknown' | 'not-separate'

/**
 * What an office with nobody recorded in it means. Only a STATED vacancy is
 * vacant. Otherwise a missing head of state is a gap in the data, while a
 * missing head of government is normally one person holding both offices.
 */
export const officeState = (
  role: LeaderRole,
  holder: object | null | undefined,
  vacant: readonly LeaderRole[] | undefined
): OfficeState => {
  if (holder) return 'held'
  if (vacant?.includes(role)) return 'vacant'
  return role === 'headOfState' ? 'unknown' : 'not-separate'
}
