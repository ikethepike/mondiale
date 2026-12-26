import { defineGameHandler } from '../server-side'
import { handleTimelineReady } from './timeline-turns'

export const timelineReadyHandler = defineGameHandler(
  'timeline-ready',
  async ({ game, eventTarget, io, redis, socket }) =>
    handleTimelineReady({ io, redis, socket, eventTarget }, game, eventTarget.playerId)
)
