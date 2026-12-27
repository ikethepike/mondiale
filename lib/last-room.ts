import { GAME_STATE_TTL_SECONDS } from './game-ttl'

const LAST_ROOM_STORAGE_KEY = 'GL_LAST_ROOM'

/** An installed app reopens on the home page, so the seat it left is kept here. */
export const rememberRoom = (id: string): void =>
  localStorage.setItem(LAST_ROOM_STORAGE_KEY, JSON.stringify({ id, at: Date.now() }))

/** The room this browser last held a seat in, while the server may still have it. */
export const lastRoom = (): string | undefined => {
  try {
    const { id, at } = JSON.parse(localStorage.getItem(LAST_ROOM_STORAGE_KEY) ?? '{}')
    const live = typeof at === 'number' && Date.now() - at < GAME_STATE_TTL_SECONDS * 1000
    return live && typeof id === 'string' ? id : undefined
  } catch {
    return undefined
  }
}

/** Drops one room, never a seat still held in another. */
export const forgetRoom = (id: string): void => {
  if (lastRoom() === id) localStorage.removeItem(LAST_ROOM_STORAGE_KEY)
}
