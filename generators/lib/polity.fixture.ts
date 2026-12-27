import { countryLeadersFrom, countryPartiesFrom } from './polity'
import type { ISOCountryCode } from '../../types/geography.types'
import type { LeaderMapping } from '../../types/leader.types'
import type { PartyMapping } from '../../types/party.types'
import type {
  PolityChamber,
  PolityCountry,
  PolityOfficeHolder,
  PolityParty,
  PolitySeating,
} from '../../types/polity.types'

/** Invented countries in polity's v2 shape, one per case v1 could not express. */

const holder = (name: string, extra: Partial<PolityOfficeHolder> = {}): PolityOfficeHolder => ({
  person: { qid: 'Q1' },
  name,
  party: null,
  ...extra,
})

const party = (qid: string, name: string, extra: Partial<PolityParty> = {}): PolityParty => ({
  entity: { qid, label: name },
  name,
  kind: 'party',
  ideologies: [],
  groupings: [],
  colors: [],
  logo: { file: `${qid}.svg`, url: '', host: 'commons', non_free: false },
  ...extra,
})

const row = (
  qid: string | null,
  name: string,
  seats: number,
  standing: PolitySeating['standing'],
  extra: Partial<PolitySeating> = {}
): PolitySeating => ({ party: qid, name, seats, share: 0, standing, ...extra })

const chamber = (
  seats_total: number,
  composition: PolitySeating[],
  extra: Partial<PolityChamber> = {}
): PolityChamber => ({ role: 'unicameral', name: 'Assembly', seats_total, composition, ...extra })

const PARTIES = Object.fromEntries(
  [party('Q10', 'Alpha'), party('Q20', 'Beta'), party('Q30', 'Gamma')].map(entry => [
    entry.entity.qid,
    entry,
  ])
)

const country = (extra: Partial<PolityCountry>): PolityCountry => ({
  iso: 'XX',
  name: 'Exampleland',
  head_of_state: holder('Ada State'),
  head_of_government: holder('Grace Premier', { party: { qid: 'Q10', label: 'Alpha' } }),
  executive_power: 'head_of_government',
  parties: PARTIES,
  chambers: [
    chamber(100, [
      row('Q10', 'Alpha', 60, 'government'),
      row('Q20', 'Beta', 30, 'opposition'),
      row('Q30', 'Gamma', 10, 'opposition'),
    ]),
  ],
  ...extra,
})

export const POLITY_CASES = {
  ordinary: country({}),
  vacantState: country({ head_of_state: null, vacant_offices: ['head_of_state'] }),
  unknownState: country({ head_of_state: null }),
  vacantPremier: country({
    head_of_state: holder('Ada State', { party: { qid: 'Q20', label: 'Beta' } }),
    head_of_government: null,
    vacant_offices: ['head_of_government'],
  }),
  combinedOffices: country({
    head_of_state: holder('Ada State', { party: { qid: 'Q10', label: 'Alpha' } }),
    head_of_government: null,
    executive_power: 'head_of_state',
  }),
  noQid: country({
    head_of_state: holder('Ada State', { person: {} }),
    head_of_government: holder('Grace Premier', { person: {} }),
  }),
  coHolders: country({
    head_of_state: holder('Ada State', {
      born_year: 1970,
      since: '2020-01-01',
      co_holders: [{ name: 'Bo State', qid: 'Q2' }, { name: 'Cy State' }],
    }),
    head_of_government: null,
    executive_power: 'head_of_state',
  }),
  noChambers: country({ chambers: [], legislature: { state: 'unresolved' } }),
  noComposition: country({ chambers: [chamber(100, [])] }),
  suspended: country({ legislature: { state: 'suspended' } }),
  overfull: country({
    chambers: [
      chamber(100, [
        row('Q10', 'Alpha', 60, 'government'),
        row('Q20', 'Beta', 30, 'backing'),
        row('Q30', 'Gamma', 20, 'opposition'),
      ]),
    ],
  }),
  members: country({
    head_of_government: holder('Grace Premier', { party: { qid: 'Q20', label: 'Beta' } }),
    chambers: [
      // Listed first on purpose: a chamber is picked by role.
      chamber(20, [row('Q30', 'Gamma', 20, 'government')], { role: 'upper', name: 'Senate' }),
      chamber(
        100,
        [
          row(null, 'Caucus', 55, 'government', {
            members: [
              { name: 'BET', seats: 40, qid: 'Q20' },
              { name: 'Independent', seats: 15 },
            ],
          }),
          row('Q10', 'Alpha', 25, 'opposition'),
          row('Q30', 'Gamma', 20, 'opposition'),
        ],
        { role: 'lower' }
      ),
    ],
  }),
  unstatedGovernment: country({
    chambers: [
      chamber(100, [
        row('Q10', 'Alpha', 60, 'non_attached'),
        row('Q20', 'Beta', 30, 'non_attached'),
        row('Q30', 'Gamma', 10, 'non_attached'),
      ]),
    ],
  }),
} satisfies { [name: string]: PolityCountry }

export type PolityCase = keyof typeof POLITY_CASES

/** Real codes to file the cases under, since every reader is keyed by one. */
export const CASE_CODE: { [name in PolityCase]: ISOCountryCode } = {
  ordinary: 'SE',
  vacantState: 'HT',
  unknownState: 'NO',
  vacantPremier: 'DK',
  combinedOffices: 'US',
  noQid: 'FI',
  coHolders: 'SM',
  noChambers: 'IS',
  noComposition: 'JM',
  suspended: 'BF',
  overfull: 'RO',
  members: 'ZA',
  unstatedGovernment: 'RS',
}

const mapped = <Value>(read: (country: PolityCountry) => Value) =>
  Object.fromEntries(
    Object.entries(POLITY_CASES).map(([name, entry]) => [
      CASE_CODE[name as PolityCase],
      read(entry),
    ])
  )

export const caseLeaders = (): LeaderMapping => mapped(countryLeadersFrom)

/** Logos are stamped as the generator would, once their files are saved. */
export const caseParties = (): PartyMapping =>
  mapped(entry => {
    const { entry: stored, logos } = countryPartiesFrom(entry)
    for (const logo of logos) logo.party.logo = `/parties/${logo.qid}.webp`
    return stored
  })
