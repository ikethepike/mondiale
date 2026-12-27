/** The prerendered pages, which the service worker keeps for offline. */
export const SHELL_PAGES = ['/', '/atlas', '/sources', '/privacy']
export const OFFLINE_PAGE = '/offline'

export type CachePolicy = 'page' | 'payload' | 'asset' | 'image' | 'network'

interface RequestShape {
  method: string
  mode: string
  destination: string
  sameOrigin: boolean
  pathname: string
  ranged: boolean
}

/** How the service worker answers a request. */
export const cachePolicyFor = (request: RequestShape): CachePolicy => {
  if (request.method !== 'GET' || !request.sameOrigin) return 'network'
  if (request.mode === 'navigate') return 'page'
  // A cache cannot hold a partial response, and every anthem is asked for in ranges.
  if (request.ranged) return 'network'
  // The one part of /_nuxt that is not content-hashed: how the app hears of a deploy.
  if (request.pathname.startsWith('/_nuxt/builds/')) return 'network'
  if (request.pathname.startsWith('/_nuxt/')) return 'asset'
  if (request.pathname.startsWith('/fonts/')) return 'asset'
  if (request.pathname.endsWith('/_payload.json')) return 'payload'
  if (request.destination === 'image') return 'image'
  return 'network'
}

/** Every hashed file a page or stylesheet names. */
export const assetsNamedIn = (source: string): string[] => {
  const absolute = source.match(/\/_nuxt\/(?!builds\/)[\w.-]+\.\w+/g) ?? []
  const relative = [...source.matchAll(/url\(["']?\.\/([\w.-]+\.\w+)/g)].map(
    ([, file]) => `/_nuxt/${file}`
  )
  return [...new Set([...absolute, ...relative])]
}
