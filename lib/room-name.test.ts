import { describe, expect, it } from 'vitest'
import { isDrawnRoomName, newRoomName, roomPathFromInvite } from './room-name'

describe('roomPathFromInvite', () => {
  it.each([
    ['https://mondiale.app/room/beat-nose-month'],
    ['mondiale.app/room/beat-nose-month?variant=europe'],
    ['Join my game of Mondiale https://mondiale.app/room/beat-nose-month see you there'],
    ['beat-nose-month'],
    ['  Beat nose, month. '],
  ])('reads %s', invite => {
    expect(roomPathFromInvite(invite)).toBe('/room/beat-nose-month')
  })

  it.each([
    [''],
    ['beat nose'],
    ['one too many words'],
    ['https://mondiale.app'],
    ['https://mondiale.app/atlas'],
    ['mondiale.app/atlas'],
    ['mondiale.app.uk'],
    [`/room/${'a'.repeat(65)}`],
    ['/room/'],
  ])('finds no room in %j', invite => {
    expect(roomPathFromInvite(invite)).toBeUndefined()
  })

  it('reads back every name the game draws', () => {
    for (let draw = 0; draw < 200; draw++) {
      const name = newRoomName()
      expect(isDrawnRoomName(name)).toBe(true)
      expect(roomPathFromInvite(name)).toBe(`/room/${name}`)
    }
  })
})
