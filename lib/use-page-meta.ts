import {
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TITLE,
  SOCIAL_CARD_SIZE,
  SOCIAL_CARDS,
  type SocialCard,
} from './site'

interface PageMeta {
  path: string
  title?: string
  /** What a shared link says, where that differs from the tab's title. */
  shareTitle?: string
  description?: string
  card?: SocialCard
  /** False for pages that must unfurl but never be found in a search. */
  indexed?: boolean
}

/** A page's title, description, canonical address and link preview. */
export const usePageMeta = ({
  path,
  title,
  shareTitle,
  description = SITE_DESCRIPTION,
  card = 'world',
  indexed = true,
}: PageMeta) => {
  const { siteUrl } = useRuntimeConfig().public
  const absolute = (to: string) => new URL(to, siteUrl).href
  const { path: cardPath, alt } = SOCIAL_CARDS[card]
  const fullTitle = title ? `${title} · ${SITE_NAME}` : SITE_TITLE
  const sharedTitle = shareTitle ?? fullTitle

  useSeoMeta({
    title: fullTitle,
    description,
    robots: indexed ? 'index, follow, max-image-preview:large' : 'noindex',
    ogType: 'website',
    ogSiteName: SITE_NAME,
    ogLocale: 'en_US',
    ogTitle: sharedTitle,
    ogDescription: description,
    ogUrl: absolute(path),
    ogImage: absolute(cardPath),
    ogImageType: 'image/png',
    ogImageWidth: SOCIAL_CARD_SIZE.width,
    ogImageHeight: SOCIAL_CARD_SIZE.height,
    ogImageAlt: alt,
    twitterCard: 'summary_large_image',
    twitterTitle: sharedTitle,
    twitterDescription: description,
    twitterImage: absolute(cardPath),
    twitterImageAlt: alt,
  })
  if (indexed) useHead({ link: [{ rel: 'canonical', href: absolute(path) }] })
}
