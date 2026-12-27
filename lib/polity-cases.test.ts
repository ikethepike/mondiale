import { afterEach, describe, expect, it, vi } from 'vitest'
import { CASE_CODE, POLITY_CASES, type PolityCase } from '../generators/lib/polity.fixture'
import { fetchPolity, primaryChamber } from '../generators/lib/polity'
import { coalitionSummary, houseScale, membersLine } from './government'
import {
  countryLedBy,
  leaderBirth,
  leaderNames,
  leaderRoles,
  leaderTenure,
  politicalLeader,
  quizLeader,
} from './leaders'
import {
  benchesOf,
  benchStandings,
  chamberOf,
  chamberSeats,
  chambersWithGovernment,
  governingParty,
  impostorParties,
  matchInRoster,
  partiesOf,
  partiesOutOfPower,
  playableChambers,
} from './parties'

vi.mock('~~/data/leaders.gen', async () => ({
  LEADERS: (await import('../generators/lib/polity.fixture')).caseLeaders(),
}))
vi.mock('~~/data/parties.gen', async () => ({
  PARTIES: (await import('../generators/lib/polity.fixture')).caseParties(),
}))

const code = (name: PolityCase) => CASE_CODE[name]
const officesOf = (name: PolityCase) =>
  leaderRoles(code(name)).map(({ role, label }) => `${role}: ${label}`)

describe('offices nobody is recorded in', () => {
  it('calls a head of state vacant only where the source does', () => {
    expect(officesOf('vacantState')).toContain('Head of state: Vacant')
    expect(officesOf('unknownState')).toContain('Head of state: Unknown')
    expect(politicalLeader(code('vacantState'))?.name).toBe('Grace Premier')
  })

  it('tells a vacant premiership from one person holding both offices', () => {
    expect(officesOf('vacantPremier')).toEqual([
      'Head of state: Ada State',
      'Head of government: Vacant',
    ])
    expect(officesOf('combinedOffices')).toEqual(['Head of state: Ada State'])
  })

  it('never lets the other office stand in for a vacant executive', () => {
    expect(quizLeader(code('vacantPremier'))).toBeUndefined()
    expect(partiesOf(code('vacantPremier')).filter(party => party.leads)).toEqual([])
    expect(governingParty(code('combinedOffices'))?.name).toBe('Alpha')
  })
})

describe('leaders', () => {
  it('needs no Q-id', () => {
    expect(officesOf('noQid')).toEqual(officesOf('ordinary'))
    expect(quizLeader(code('noQid'))?.name).toBe('Grace Premier')
  })

  it('names co-holders as equals, and no one of them as the leader', () => {
    const leader = politicalLeader(code('coHolders'))!
    expect(leaderNames(leader)).toBe('Ada State, Bo State and Cy State')
    expect(officesOf('coHolders')).toEqual(['Head of state: Ada State, Bo State and Cy State'])
    expect(quizLeader(code('coHolders'))).toBeUndefined()
    expect(countryLedBy(code('coHolders'), 'Bo State')).toBe(true)
  })

  it('prints no tenure or birth year beside several names', () => {
    const leader = politicalLeader(code('coHolders'))!
    expect(leader).toMatchObject({ sinceYear: 2020, bornYear: 1970 })
    expect(leaderTenure(leader)).toBeUndefined()
    expect(leaderBirth(leader)).toBeUndefined()
  })
})

describe('chambers', () => {
  it('keeps a country with no chamber, and its parties', () => {
    expect(primaryChamber(POLITY_CASES.noChambers)).toBeUndefined()
    expect(partiesOf(code('noChambers')).map(party => party.name)).toEqual([
      'Alpha',
      'Beta',
      'Gamma',
    ])
    expect(chamberOf(code('noChambers'))?.legislatureState).toBe('unresolved')
    expect(chamberSeats(code('noChambers'))).toBeUndefined()
    expect(benchesOf(code('noChambers'))).toEqual([])
  })

  it('reads an empty composition as no data rather than nobody seated', () => {
    const chamber = chamberOf(code('noComposition'))
    expect(chamber?.declaredSeats).toBe(100)
    expect(chamber).not.toHaveProperty('listedSeats')
    expect(benchStandings(code('noComposition'))).toBeUndefined()
    expect(playableChambers()).not.toContain(code('noComposition'))
  })

  it('picks the lower house by role, not by position', () => {
    expect(primaryChamber(POLITY_CASES.members)?.role).toBe('lower')
  })

  it('never plays a suspended legislature as a sitting one', () => {
    expect(benchesOf(code('suspended'))).toHaveLength(3)
    expect(playableChambers()).not.toContain(code('suspended'))
    expect(benchStandings(code('suspended'))).toBeUndefined()
    expect(playableChambers()).toContain(code('ordinary'))
  })

  it('draws an overfull chamber whole, with every bench as listed', () => {
    const benches = benchesOf(code('overfull'))
    expect(benches.map(bench => bench.seats)).toEqual([60, 30, 20])
    expect(benches.reduce((sum, bench) => sum + bench.share, 0)).toBeCloseTo(1, 3)
    expect(chamberSeats(code('overfull'))).toBe(100)
    expect(houseScale(100, benches)).toBe(110)
    expect(houseScale(100, benchesOf(code('ordinary')))).toBe(100)
  })
})

describe('parties inside a bloc', () => {
  const iso = code('members')

  it('adds none of their seats to a total', () => {
    expect(chamberOf(iso)?.listedSeats).toBe(100)
    expect(benchesOf(iso).reduce((sum, bench) => sum + bench.seats, 0)).toBe(100)
    const summary = coalitionSummary(iso, 100, 'Caucus', [
      { name: 'Caucus', seats: 55, standing: 'government' },
      { name: 'Alpha', seats: 25, standing: 'opposition' },
    ])
    expect(summary.seats).toBe(55)
    expect(membersLine(summary.members[0]?.members)).toBe('Includes Beta 40, Independent 15')
  })

  it('finds a party on the bench that seats it, and still names it as the governing party', () => {
    const roster = partiesOf(iso).filter(party => party.seats)
    expect(matchInRoster('Beta', roster, iso)?.name).toBe('Caucus')
    expect(governingParty(iso)?.name).toBe('Beta')
  })

  it('never says a party inside the government is out of power', () => {
    expect(partiesOf(iso).map(party => party.name)).toContain('Beta')
    expect(partiesOutOfPower(iso).map(party => party.name)).toEqual(['Alpha', 'Gamma'])
  })
})

describe('a government the source does not state', () => {
  it('is unknown, not a chamber of opposition', () => {
    const iso = code('unstatedGovernment')
    expect(benchesOf(iso)).toHaveLength(3)
    expect(benchStandings(iso)).toBeUndefined()
    expect(chambersWithGovernment()).not.toContain(iso)
    expect(partiesOutOfPower(iso)).toEqual([])
    expect(impostorParties(iso)).toEqual([])
  })
})

describe('fetchPolity', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('refuses a v1 response', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({ schema_version: '1.1.0', generated_at: '2026-01-01', countries: {} })
    )
    await expect(fetchPolity()).rejects.toThrow('not major 2')
  })
})
