import type { Game } from '~~/types/game.types'
import type { GameServer } from '../server-side'

/** Whether any of these socket ids holds a seat — spectators and bots never count. */
export const seatsAPlayer = (
  game: Pick<Game, 'players'>,
  connectedIds: Iterable<string | undefined>
): boolean => [...connectedIds].some(id => !!id && !!game.players[id] && !game.players[id].bot)

export const isPlayerPresent = async (io: GameServer, game: Game): Promise<boolean> => {
  const sockets = await io.in(game.id).fetchSockets()
  return seatsAPlayer(
    game,
    sockets.map(socket => socket.data.playerId)
  )
}
