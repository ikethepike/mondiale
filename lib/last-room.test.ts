import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GAME_STATE_TTL_SECONDS } from './game-ttl'
import { forgetRoom, lastRoom, rememberRoom } from './last-room'

beforeEach(() => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  })
  vi.useFakeTimers()
  return () => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

describe('the last room', () => {
  it('survives being refused by another room', () => {
    rememberRoom('beat-nose-month')
    forgetRoom('full-other-room')
    expect(lastRoom()).toBe('beat-nose-month')
    forgetRoom('beat-nose-month')
    expect(lastRoom()).toBeUndefined()
  })

  it('lasts as long as the server keeps the game', () => {
    rememberRoom('beat-nose-month')
    vi.advanceTimersByTime(GAME_STATE_TTL_SECONDS * 1000 - 1)
    expect(lastRoom()).toBe('beat-nose-month')
    vi.advanceTimersByTime(1)
    expect(lastRoom()).toBeUndefined()
  })
})
