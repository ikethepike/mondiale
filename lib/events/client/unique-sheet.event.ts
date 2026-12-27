import type { ClientSideEventHandler } from '~~/lib/events/client-registry'
import { uniqueKey } from '~~/lib/unique-or-bust'

/** Unique or Bust: the words this seat already wrote, after a reload. */
export const uniqueSheetEvent: ClientSideEventHandler = async ({ gameStore, payload }) => {
  if (payload.event !== 'unique-sheet' || !gameStore.game) return
  const { event: _event, ...sheet } = payload
  gameStore.uniqueSheets = {
    ...gameStore.uniqueSheets,
    [uniqueKey(gameStore.game.id, sheet.round)]: sheet,
  }
}
