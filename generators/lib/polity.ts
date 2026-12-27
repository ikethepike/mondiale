import { isBoilerplateCredit } from './licence'
import { LEADER_ROLES, officeState, ROLE_BY_OFFICE } from '../../lib/offices'
import type { CountryLeaders, LeaderEntry, LeaderRole } from '../../types/leader.types'
import type { CountryParties, Party, PartyMember } from '../../types/party.types'
import type {
  PolityChamber,
  PolityCountry,
  PolityDataset,
  PolityImage,
  PolityOfficeHolder,
  PolityParty,
  PolitySeating,
} from '../../types/polity.types'

/**
 * polity, read once for every generator that needs it: where it is published,
 * and how a country in it becomes the leaders and parties this app stores.
 */

export const POLITY_URL = 'https://kodwerk-ab.github.io/polity/v2/polity.json'
const SCHEMA_MAJOR = '2'
/** Under this a response is a broken build, not a smaller world. */
const COUNTRY_FLOOR = 150

export const fetchPolity = async (): Promise<PolityDataset> => {
  process.stdout.write(`Fetching ${POLITY_URL}\n`)
  const response = await fetch(POLITY_URL)
  if (!response.ok) throw new Error(`polity: HTTP ${response.status}`)
  const dataset: PolityDataset = await response.json()

  // v1 guarantees values v2 leaves out, so one read as the other parses cleanly
  // and means something else.
  const version = dataset.schema_version
  if (version?.split('.')[0] !== SCHEMA_MAJOR) {
    throw new Error(`polity schema ${version} is not major ${SCHEMA_MAJOR}`)
  }
  const count = Object.keys(dataset.countries ?? {}).length
  if (count < COUNTRY_FLOOR) {
    throw new Error(`polity returned only ${count} countries — refusing to overwrite`)
  }
  process.stdout.write(
    `  polity ${version}, built ${dataset.generated_at.slice(0, 10)}, ${count} countries\n`
  )
  return dataset
}

const leaderFrom = (holder: PolityOfficeHolder): LeaderEntry => {
  const year = holder.since ? Number(holder.since.slice(0, 4)) : undefined
  return {
    name: holder.name,
    ...(holder.co_holders?.length ? { coHolders: holder.co_holders.map(({ name }) => name) } : {}),
    ...(holder.description ? { description: holder.description } : {}),
    ...(holder.born_year ? { bornYear: holder.born_year } : {}),
    ...(holder.since ? { sinceDate: holder.since } : {}),
    ...(year !== undefined && Number.isFinite(year) ? { sinceYear: year } : {}),
    ...(holder.office?.label ? { office: holder.office.label } : {}),
    ...(holder.party?.label ? { party: holder.party.label } : {}),
  }
}

const holderOf = (country: PolityCountry, role: LeaderRole) =>
  role === 'headOfState' ? country.head_of_state : country.head_of_government

const vacantRoles = (country: PolityCountry): LeaderRole[] =>
  (country.vacant_offices ?? []).flatMap(office => ROLE_BY_OFFICE[office] ?? [])

export const countryLeadersFrom = (country: PolityCountry): CountryLeaders => {
  const vacant = vacantRoles(country)
  const leaders: CountryLeaders = {
    executivePower: country.executive_power,
    ...(vacant.length ? { vacant } : {}),
  }
  for (const role of LEADER_ROLES) {
    const holder = holderOf(country, role)
    if (holder) leaders[role] = leaderFrom(holder)
  }
  return leaders
}

/** The Commons file behind each portrait. */
export const portraitFiles = (country: PolityCountry): { role: LeaderRole; file: string }[] =>
  LEADER_ROLES.flatMap(role => {
    const file = holderOf(country, role)?.portrait?.file
    return file ? [{ role, file }] : []
  })

/**
 * The chamber a citizen means by "parliament": the lower house where a country
 * has two, because that is where a government is made and unmade; the only
 * chamber where it has one. Undefined where no legislature could be resolved.
 */
export const primaryChamber = (country: PolityCountry): PolityChamber | undefined =>
  (['lower', 'unicameral', 'upper'] as const)
    .map(role => country.chambers.find(chamber => chamber.role === role))
    .find(chamber => !!chamber)

/**
 * The party a citizen would name as governing: the HEAD OF GOVERNMENT'S, and
 * the head of state's where one person holds both offices. A vacant premiership
 * is not that case, so it names nobody.
 */
const leadPartyQid = (country: PolityCountry): string | undefined => {
  const premier = country.head_of_government
  if (premier?.party) return premier.party.qid
  if (officeState('headOfGovernment', premier, vacantRoles(country)) === 'vacant') return undefined
  return country.head_of_state?.party?.qid
}

/**
 * The bench the leader's party actually sits on.
 *
 * Frequently NOT a row with that party's own Q-id. France's chamber seats
 * "Together for the Republic group" while Macron leads Renaissance; Poland's
 * seats "Civic Coalition" while Tusk leads Civic Platform; Brazil's seats
 * "Brazil of Hope" while Lula leads the Workers' Party. polity records the
 * membership on the bloc as `members` (Wikidata P527), and the Q-ids match
 * exactly — without it, 19 countries including all three of those were
 * unjoinable. A row's own `members` say the same thing for an alliance the
 * registry does not break down.
 */
const leadBench = (country: PolityCountry, chamber: PolityChamber): PolitySeating | undefined => {
  const lead = leadPartyQid(country)
  if (!lead) return undefined
  const partsOf = (row: PolitySeating) => [
    ...((row.party ? country.parties[row.party]?.members : undefined) ?? []),
    ...(row.members ?? []),
  ]
  return (
    chamber.composition.find(row => row.party === lead) ??
    chamber.composition.find(row => partsOf(row).some(part => part.qid === lead))
  )
}

const membersOf = (country: PolityCountry, rows: readonly PolitySeating[]): PartyMember[] =>
  rows
    .flatMap(row => row.members ?? [])
    .map(({ name, seats, qid }) => ({
      // The breakdown prints initials; the registry often has the party's name.
      name: (qid ? country.parties[qid]?.name : undefined) ?? name,
      seats,
      ...(qid ? { qid } : {}),
    }))

/** polity's alignment bands, in the words the previous roster used. */
const POSITION_BY_BAND: Record<string, string> = {
  left: 'left-wing',
  centre_left: 'centre-left',
  centre: 'centrism',
  centre_right: 'centre-right',
  right: 'right-wing',
}

const partyFrom = (party: PolityParty): Party => ({
  name: party.name,
  ...(party.endonym ? { endonym: party.endonym } : {}),
  ...(party.abbreviation ? { abbreviation: party.abbreviation } : {}),
  qid: party.entity.qid,
  ...(party.ideologies.length
    ? { ideologies: party.ideologies.map(i => i.label).filter((l): l is string => !!l) }
    : {}),
  ...(party.alignment_raw
    ? { position: party.alignment_raw }
    : party.alignment && POSITION_BY_BAND[party.alignment]
      ? { position: POSITION_BY_BAND[party.alignment] }
      : {}),
  // Bare hex, no leading `#` — the shape the roster has always used.
  ...(party.colors.length ? { colors: party.colors.map(c => c.replace(/^#/, '')) } : {}),
  ...(party.founded_year ? { foundedYear: party.founded_year } : {}),
  // Not a party anyone can be asked to name. `coalition` is the existing flag
  // for "counts in the chamber's arithmetic, never dealt as a subject", and
  // three of polity's `kind` values mean exactly that: an electoral alliance
  // ("which logo is not a ruling party" has no honest answer when the answer is
  // an alliance of five), a parliamentary group, and the chamber's own
  // bookkeeping — the independents and vacancies that really do hold seats.
  ...(['electoral_alliance', 'parliamentary_group', 'independents', 'residual'].includes(party.kind)
    ? { coalition: true }
    : {}),
  ...(party.groupings.length
    ? { groupings: party.groupings.map(g => g.label).filter((l): l is string => !!l) }
    : {}),
})

/** A bench's place in the chamber. Shares are of the LISTED seats, so they sum
 *  to one however far those drift from the declared total. */
const seatingFrom = (
  row: PolitySeating,
  seats: number,
  listedSeats: number
): Pick<Party, 'seats' | 'seatShare' | 'standing' | 'alliance'> => ({
  seats,
  ...(seats && listedSeats ? { seatShare: Math.round((seats / listedSeats) * 1e4) / 1e4 } : {}),
  standing: row.standing,
  ...(row.alliance ? { alliance: row.alliance } : {}),
})

export interface WantedLogo {
  qid: string
  file: string
  party: Party
  /** Goes on the party only once its logo is saved: a credit names a file. */
  credit?: LogoCredit
}

type LogoCredit = Pick<Party, 'nonFree' | 'credit' | 'license' | 'logoRestrictions'>

const logoCredit = (logo: PolityImage, partyName: string): LogoCredit => {
  const author = logo.credit && !isBoilerplateCredit(logo.credit) ? logo.credit : undefined
  // Fair use, which this project publishes deliberately — political parties are
  // public entities and the round is educational.
  const credit = logo.non_free ? (author ?? partyName) : author
  return {
    ...(logo.non_free ? { nonFree: true } : {}),
    ...(credit ? { credit } : {}),
    ...(logo.license ? { license: logo.license } : {}),
    ...(logo.restrictions?.length ? { logoRestrictions: logo.restrictions.join('|') } : {}),
  }
}

/**
 * One country's roster and chamber, plus the logos to fetch for it.
 *
 * `carried` is the frozen Factbook roster (`data/parties-factbook.gen.ts`). It
 * supplies BREADTH only — never seats, never standing: polity records a party
 * when it holds seats, while the Factbook lists every registered party, and
 * those unseated parties are what Rulers draws its impostors from.
 */
export const countryPartiesFrom = (
  country: PolityCountry,
  carried: readonly Party[] = []
): { entry: CountryParties; logos: WantedLogo[] } => {
  const chamber = primaryChamber(country)
  const composition = chamber?.composition ?? []
  // Never `members`: those seats are already in the row that lists them.
  const listedSeats = composition.reduce((sum, row) => sum + row.seats, 0)
  const parties: Party[] = []
  const logos: WantedLogo[] = []
  const seen = new Set<string>()

  const governing = chamber ? leadBench(country, chamber) : undefined
  const lead = leadPartyQid(country)

  // A party can hold TWO rows in one chamber — Sweden has seated the Sweden
  // Democrats as 70 backing and 2 government, when two of their members took
  // ministerial posts. Seats are SUMMED across the rows while the SIDE comes
  // from the largest, so rows are taken biggest-first.
  for (const row of [...composition].sort((a, b) => b.seats - a.seats)) {
    if (!row.party) continue
    const source = country.parties[row.party]
    if (!source || seen.has(row.party)) continue
    seen.add(row.party)
    const rows = composition.filter(({ party }) => party === row.party)
    const members = membersOf(country, rows)
    const party: Party = {
      ...partyFrom(source),
      ...seatingFrom(
        row,
        rows.reduce((sum, { seats }) => sum + seats, 0),
        listedSeats
      ),
      ...(members.length ? { members } : {}),
    }
    if (governing && row.party === governing.party) {
      party.leads = true
      // Where the bench is a parliamentary GROUP rather than a party, the
      // answer a player should give is the leader's own party — France's
      // chamber seats "Renaissance group" and Macron leads Renaissance — so
      // the group is renamed to it. The seats stay the group's, because those
      // are the seats the arc draws.
      //
      // The leader's party is often absent from the country's own registry —
      // polity registers what holds SEATS, and Macron's Renaissance holds
      // none in its own name. Its label rides the group's `members` list,
      // which is the link that found the bench in the first place.
      const own =
        (lead ? country.parties[lead]?.name : undefined) ??
        source.members?.find(member => member.qid === lead)?.label ??
        members.find(member => member.qid === lead)?.name
      if (source.kind === 'parliamentary_group' && own) {
        party.name = own
        delete party.coalition
      }
      // A bloc the leader personally belongs to is the answer a player would
      // give, whatever Wikidata files it as. Argentina's La Libertad Avanza
      // is classed an electoral alliance — defensible historically — but it
      // is Milei's party, and refusing to deal it would drop the country for
      // a taxonomy argument rather than a factual one.
      if (row.party === lead) delete party.coalition
    }
    parties.push(party)
    if (source.logo) {
      logos.push({
        qid: row.party,
        file: source.logo.file,
        party,
        credit: logoCredit(source.logo, source.name),
      })
    }
  }

  // A seated row the registry does not hold is still real seats — small
  // parties, independents, a chamber's own bookkeeping — and dropping them lost
  // 19% of the world's benches from the arithmetic. Carried by NAME, with no
  // logo, so they count toward the arc without ever being dealt as an option.
  for (const row of composition) {
    if ((row.party && country.parties[row.party]) || !row.seats) continue
    const members = membersOf(country, [row])
    parties.push({
      name: row.name,
      ...seatingFrom(row, row.seats, listedSeats),
      ...(members.length ? { members } : {}),
      coalition: true,
    })
  }

  // Parties in the registry that hold no seats still belong to the roster —
  // they are what an impostor row is drawn from elsewhere.
  for (const [qid, source] of Object.entries(country.parties)) {
    if (seen.has(qid)) continue
    seen.add(qid)
    const party = partyFrom(source)
    parties.push(party)
    if (source.logo) logos.push({ qid, file: source.logo.file, party })
  }

  // Merged by Q-id, which both sides carry. A party polity already placed
  // wins, because its record is current and carries the standing.
  for (const old of carried) {
    if (old.qid && seen.has(old.qid)) continue
    // A seated party with no Q-id was matched by name above; skip a duplicate.
    if (parties.some(party => party.name === old.name)) continue
    if (old.qid) seen.add(old.qid)
    const { seats, seatShare, standing, alliance, leads, ...rest } = old
    parties.push(rest)
  }

  return {
    entry: {
      parties,
      ...(country.legislature ? { legislatureState: country.legislature.state } : {}),
      ...(chamber
        ? {
            legislature: chamber.name,
            structure: chamber.role === 'unicameral' ? 'unicameral' : 'bicameral',
            declaredSeats: chamber.seats_total,
            ...(composition.length ? { listedSeats } : {}),
            ...(chamber.last_election ? { lastElection: chamber.last_election } : {}),
          }
        : {}),
    },
    logos,
  }
}
