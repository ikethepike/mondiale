import { generate } from 'random-words'

/**
 * A fresh room id, drawn at the moment a game is created — never at render
 * time: the home page is prerendered, so a name drawn in setup is baked into
 * the HTML and every pre-hydration "Create Game" lands in the same room.
 */
export const newRoomName = (): string => generate({ exactly: 3, join: '-' }) as string

const THREE_WORDS = /^[a-z]+(-[a-z]+){2}$/

/** Whether an id reads as a name the game drew, so it is safe to print in a link preview. */
export const isDrawnRoomName = (id: string): boolean => THREE_WORDS.test(id)

/**
 * The room an invite points at: a link, a message with a link in it, or the
 * three words read out across a table. Undefined when it names no room.
 */
export const roomPathFromInvite = (invite: string): string | undefined => {
  const linked = invite.match(/\/room\/([\w-]{1,64})(?![\w-])/)?.[1]
  if (linked) return `/room/${linked}`
  // Any other address also splits into words: mondiale.app/atlas is not a room.
  if (/[/:@]|\w\.\w/.test(invite)) return undefined
  const words =
    invite
      .toLowerCase()
      .match(/[a-z]+/g)
      ?.join('-') ?? ''
  return isDrawnRoomName(words) ? `/room/${words}` : undefined
}

/** A fresh room's path carrying the create form's fields (the variant). Reads
 *  `toString()`, not `.size`, which Safari before 17 lacks. */
export const newRoomPath = (fields: Iterable<[string, string]>): string => {
  const query = new URLSearchParams([...fields]).toString()
  return `/room/${newRoomName()}${query ? `?${query}` : ''}`
}
