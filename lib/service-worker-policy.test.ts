import { describe, expect, it } from 'vitest'
import { assetsNamedIn, cachePolicyFor } from './service-worker-policy'

const policy = (pathname: string, request: Partial<Parameters<typeof cachePolicyFor>[0]> = {}) =>
  cachePolicyFor({
    method: 'GET',
    mode: 'cors',
    destination: '',
    sameOrigin: true,
    ranged: false,
    pathname,
    ...request,
  })

describe('cachePolicyFor', () => {
  it('keeps hashed files, fonts, payloads and pictures', () => {
    expect(policy('/_nuxt/DGKrWm5Q.js', { destination: 'script' })).toBe('asset')
    expect(policy('/fonts/lusitana/Lusitana.woff2', { destination: 'font' })).toBe('asset')
    expect(policy('/atlas/_payload.json')).toBe('payload')
    expect(policy('/landmarks/petra.webp', { destination: 'image' })).toBe('image')
  })

  it('answers navigations as pages wherever they lead', () => {
    expect(policy('/room/beat-nose-month', { mode: 'navigate' })).toBe('page')
  })

  it('leaves live traffic alone', () => {
    expect(policy('/_nuxt/builds/latest.json')).toBe('network')
    expect(policy('/socket.io/')).toBe('network')
    expect(policy('/health')).toBe('network')
    expect(policy('/_nuxt/a.js', { method: 'POST' })).toBe('network')
    expect(policy('/_nuxt/a.js', { sameOrigin: false })).toBe('network')
    expect(policy('/anthems/se.mp3', { destination: 'audio', ranged: true })).toBe('network')
  })
})

describe('assetsNamedIn', () => {
  it('reads pages and stylesheets, once each', () => {
    expect(
      assetsNamedIn(
        '<script src="/_nuxt/a-1.js"></script><link href="/_nuxt/a-1.js"><link href="/_nuxt/entry.D_p.css">'
      )
    ).toEqual(['/_nuxt/a-1.js', '/_nuxt/entry.D_p.css'])
    expect(assetsNamedIn('a{mask:url(./tick.x1.svg)}b{src:url("/_nuxt/L.woff2")}')).toEqual([
      '/_nuxt/L.woff2',
      '/_nuxt/tick.x1.svg',
    ])
    expect(assetsNamedIn('"/_nuxt/builds/meta/dev.json"')).toEqual([])
  })
})
