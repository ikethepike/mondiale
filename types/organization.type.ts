import type { Region } from './geography.types'

export enum OrganizationVector {
  eu = 'European Union',
  au = 'African Union',
  nato = 'North Atlantic Treaty Organization',
  csto = 'Collective Security Treaty Organization',
  opec = 'Organization of the Petroleum Exporting Countries',
  oecd = 'Organisation for Economic Co-operation and Development',
  schengen = 'Schengen Area',
  asean = 'Association of Southeast Asian Nations',
  brics = 'BRICS',
  g20 = 'Group of Twenty',
  mercosur = 'Mercosur',
  'arab-league' = 'Arab League',
}

export type OrganizationId = keyof typeof OrganizationVector

export const isOrganizationKey = (organization: unknown): organization is OrganizationId => {
  return typeof organization === 'string' && Object.keys(OrganizationVector).includes(organization)
}

export type Organization = {
  _type: 'organization'
  id: OrganizationId
  name: string
  regions: Region[]
}

/**
 * What each club actually is — the fact a membership question is really
 * teaching, and the one "X is the odd one out" never says. Editorial, like
 * the border stories: membership itself is generated, this is the caption
 * around it. Shorthand names read better in a chip than the enum's formal
 * ones ("NATO", not "North Atlantic Treaty Organization").
 */
export interface OrganizationFacts {
  /** The year the body itself was founded, not its predecessor's. */
  founded: number
  /** How it's usually named in a sentence. */
  shortName: string
  /** One line on what belonging to it means. */
  purpose: string
}

export const ORGANIZATION_FACTS: {
  [organization in keyof typeof OrganizationVector]: OrganizationFacts
} = {
  eu: {
    founded: 1993,
    shortName: 'the EU',
    purpose:
      'A single market with free movement of people, goods and money, and a body of law its members share.',
  },
  au: {
    founded: 2002,
    shortName: 'the African Union',
    purpose:
      'The continental union of Africa’s states, successor to the 1963 Organisation of African Unity.',
  },
  nato: {
    founded: 1949,
    shortName: 'NATO',
    purpose: 'A mutual-defence alliance: an attack on one member is treated as an attack on all.',
  },
  csto: {
    founded: 2002,
    shortName: 'the CSTO',
    purpose:
      'A Russia-led mutual-defence pact of post-Soviet states, built on the 1992 Collective Security Treaty.',
  },
  opec: {
    founded: 1960,
    shortName: 'OPEC',
    purpose: 'Oil-exporting states that coordinate production to steady the price of crude.',
  },
  oecd: {
    founded: 1961,
    shortName: 'the OECD',
    purpose:
      'A club of mostly high-income democracies that sets economic standards and publishes the statistics states are compared by.',
  },
  schengen: {
    founded: 1995,
    shortName: 'the Schengen Area',
    purpose: 'Countries that dropped passport checks at the borders between them.',
  },
  asean: {
    founded: 1967,
    shortName: 'ASEAN',
    purpose: 'Southeast Asia’s club for trade, diplomacy and staying out of each other’s affairs.',
  },
  brics: {
    founded: 2009,
    shortName: 'BRICS',
    purpose:
      'Big emerging economies that want more say in a world run by Western institutions. The name comes from its first five members.',
  },
  g20: {
    founded: 1999,
    shortName: 'the G20',
    purpose:
      'A forum where 19 countries, the EU and the African Union talk through the world economy.',
  },
  mercosur: {
    founded: 1991,
    shortName: 'Mercosur',
    purpose: 'South America’s trade bloc, with shared tariffs on goods from outside.',
  },
  'arab-league': {
    founded: 1945,
    shortName: 'the Arab League',
    purpose: 'A political union of Arab states, from Mauritania to Oman, founded in Cairo.',
  },
}

export const organizationRegions: { [organization in keyof typeof OrganizationVector]: Region[] } =
  {
    au: ['africa'],
    eu: ['europe'],
    nato: ['europe', 'oceania', 'north-america'],
    csto: ['asia', 'europe'],
    opec: ['middle-east', 'south-america', 'africa'],
    oecd: ['europe', 'north-america', 'south-america', 'asia'],
    schengen: ['europe'],
    asean: ['asia'],
    brics: ['south-america', 'europe', 'asia', 'africa', 'middle-east'],
    g20: ['europe', 'asia', 'north-america', 'south-america', 'oceania', 'africa', 'middle-east'],
    mercosur: ['south-america'],
    'arab-league': ['africa', 'middle-east'],
  }
