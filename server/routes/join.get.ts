import { roomPathFromInvite } from '~~/lib/room-name'

// The join form's no-JS path, and where the system share sheet delivers an invite.
export default defineEventHandler(event => {
  const { url, text } = getQuery(event)
  const room = [url, text]
    .filter(part => typeof part === 'string')
    .map(roomPathFromInvite)
    .find(path => path)
  return sendRedirect(event, room ?? '/?join', 302)
})
