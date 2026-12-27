/** The address link previews name. Pages are prerendered, so it can't come from the request. */
export const SITE_URL = 'https://mondiale.app'
export const SITE_NAME = 'Mondiale'
export const SITE_TITLE = 'Mondiale — the multiplayer geography game'
export const SITE_DESCRIPTION =
  'Race your friends around the world on flags, borders, capitals and the stories behind them. Free, in the browser, no account needed.'

export const SOCIAL_CARD_SIZE = { width: 1200, height: 630 }

export const SOCIAL_CARDS = {
  world: {
    path: '/social/mondiale.png',
    alt: 'The Mondiale wordmark over a world map with player pawns standing on it',
  },
  invite: {
    path: '/social/invite.png',
    alt: "You're invited to a game of Mondiale: player pawns waiting on a world map",
  },
} as const

export type SocialCard = keyof typeof SOCIAL_CARDS
