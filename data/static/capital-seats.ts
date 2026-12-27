import type { ISOCountryCode } from '~~/types/geography.types'

/**
 * Second and third capitals neither the Factbook's nor Wikidata's one-name
 * field carries: seats of government, parliament or the high court a player
 * is right to call a capital.
 */
export const OTHER_CAPITALS: Partial<Record<ISOCountryCode, string[]>> = {
  BJ: ['Cotonou'],
  BO: ['Sucre', 'La Paz'],
  BI: ['Gitega', 'Bujumbura'],
  CI: ['Yamoussoukro', 'Abidjan'],
  GQ: ['Malabo', 'Ciudad de la Paz'],
  LK: ['Colombo', 'Sri Jayawardenepura Kotte'],
  MM: ['Naypyidaw', 'Yangon'],
  MY: ['Putrajaya'],
  NL: ['The Hague'],
  SZ: ['Mbabane', 'Lobamba'],
  ZA: ['Cape Town', 'Bloemfontein'],
}
