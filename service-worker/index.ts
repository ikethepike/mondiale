/// <reference lib="webworker" />
import {
  assetsNamedIn,
  cachePolicyFor,
  OFFLINE_PAGE,
  SHELL_PAGES,
  type CachePolicy,
} from '~~/lib/service-worker-policy'

declare const self: ServiceWorkerGlobalScope
declare const __BUILD_VERSION__: string
declare const __PAGE_STYLES__: string[]

const SHELL_PREFIX = 'mondiale-shell-'
const ASSET_PREFIX = 'mondiale-assets-'
const SHELL = SHELL_PREFIX + __BUILD_VERSION__
const ASSETS = ASSET_PREFIX + __BUILD_VERSION__
const IMAGES = 'mondiale-images'

/** A tab opened before a deploy still lazy-loads the previous build's chunks. */
const ASSET_BUILDS_KEPT = 2
const IMAGES_KEPT = 200
/** Every player refetches after a deploy, and the server caps its open connections. */
const INSTALL_LANES = 4
const SLOW_NETWORK_MS = 4000
const FONTS = ['/fonts/lusitana/Lusitana.woff2', '/fonts/lusitana/Lusitana-Bold.woff2']

const payloadOf = (page: string) => `${page === '/' ? '' : page}/_payload.json`

const fetchOk = async (path: string, init?: RequestInit) => {
  const response = await fetch(path, init)
  if (!response.ok) throw new Error(`${path} answered ${response.status}`)
  return response
}

const inLanes = async <Item, Result>(items: Item[], work: (item: Item) => Promise<Result>) => {
  const queue = [...items]
  const results: Result[] = []
  const lane = async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift())
      results.push(await work(item))
  }
  await Promise.all(Array.from({ length: INSTALL_LANES }, lane))
  return results
}

const keepAsset = async (cache: Cache, path: string) => {
  const response = (await caches.match(path)) ?? (await fetchOk(path))
  await cache.put(path, response.clone())
  return response
}

const install = async () => {
  const [shell, assets] = await Promise.all([caches.open(SHELL), caches.open(ASSETS)])
  const pages = await inLanes([...SHELL_PAGES, OFFLINE_PAGE], async path => {
    const response = await fetchOk(path, { cache: 'no-cache' })
    await shell.put(path, response.clone())
    return response.text()
  })
  await inLanes(SHELL_PAGES.map(payloadOf), async path =>
    shell.put(path, await fetchOk(path, { cache: 'no-cache' }))
  )

  const named = new Set([...FONTS, ...__PAGE_STYLES__, ...pages.flatMap(assetsNamedIn)])
  const nested = await inLanes([...named], async path => {
    const response = await keepAsset(assets, path)
    return path.endsWith('.css') ? assetsNamedIn(await response.text()) : []
  })
  const rest = new Set(nested.flat().filter(path => !named.has(path)))
  await inLanes([...rest], path => keepAsset(assets, path))
  await self.skipWaiting()
}

const activate = async () => {
  const names = await caches.keys()
  const spent = [
    ...names.filter(name => name.startsWith(SHELL_PREFIX) && name !== SHELL),
    ...names.filter(name => name.startsWith(ASSET_PREFIX)).slice(0, -ASSET_BUILDS_KEPT),
  ]
  await Promise.all(spent.map(name => caches.delete(name)))
  await self.registration.navigationPreload?.enable()
  await self.clients.claim()
}

const kept = (path: string) => caches.match(path, { ignoreSearch: true, ignoreVary: true })

const answerPage = async (event: FetchEvent, pathname: string) => {
  const live = Promise.resolve(event.preloadResponse).then(
    (preloaded: Response | undefined) => preloaded ?? fetch(event.request)
  )
  // Never written back: a newer build's page would name assets this worker has not kept.
  const page = SHELL_PAGES.includes(pathname) ? await kept(pathname) : undefined
  try {
    if (!page) return await live
    const slow = new Promise<Response>(resolve => setTimeout(resolve, SLOW_NETWORK_MS, page))
    return await Promise.race([live, slow])
  } catch {
    return page ?? (await kept(OFFLINE_PAGE)) ?? Response.error()
  }
}

const answerPayload = async (event: FetchEvent, pathname: string) => {
  try {
    return await fetch(event.request)
  } catch {
    return (await kept(pathname)) ?? Response.error()
  }
}

const answerAsset = async (event: FetchEvent, pathname: string) => {
  const hit = await caches.match(pathname, { ignoreVary: true })
  if (hit) return hit
  const response = await fetch(event.request)
  if (response.ok) {
    const copy = response.clone()
    event.waitUntil(caches.open(ASSETS).then(cache => cache.put(pathname, copy)))
  }
  return response
}

const refreshImage = async (request: Request) => {
  const response = await fetch(request)
  if (response.status !== 200) return response
  const cache = await caches.open(IMAGES)
  await cache.put(request, response.clone())
  const stale = (await cache.keys()).slice(0, -IMAGES_KEPT)
  await Promise.all(stale.map(entry => cache.delete(entry)))
  return response
}

const answerImage = async (event: FetchEvent) => {
  const hit = await caches.match(event.request, { ignoreVary: true })
  const fresh = refreshImage(event.request)
  if (!hit) return fresh
  event.waitUntil(fresh.catch(() => undefined))
  return hit
}

const ANSWERS: Record<
  Exclude<CachePolicy, 'network'>,
  (event: FetchEvent, pathname: string) => Promise<Response>
> = {
  page: answerPage,
  payload: answerPayload,
  asset: answerAsset,
  image: answerImage,
}

self.addEventListener('install', event => event.waitUntil(install()))
self.addEventListener('activate', event => event.waitUntil(activate()))
self.addEventListener('fetch', event => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  const policy = cachePolicyFor({
    method: request.method,
    mode: request.mode,
    destination: request.destination,
    sameOrigin: origin === self.location.origin,
    pathname,
    ranged: request.headers.has('range'),
  })
  if (policy !== 'network') event.respondWith(ANSWERS[policy](event, pathname))
})
