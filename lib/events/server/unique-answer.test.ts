import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { UNIQUE_BOARD } from '~~/lib/unique-or-bust'
import type { UniqueOrBustChallenge } from '~~/types/challenges/group-modes.type'
import type { ClientEventData } from '~~/types/events.types'
import type { Game } from '~~/types/game.types'
import { dropArmedTimersForTests } from './seat-cursor'
import { testSeat } from './test-seat'
import { createTestTable, type TestTable, uniqueGameId, warmDeferredModules } from './test-table'

let tables: TestTable[] = []
const open = async () => {
  const challenge: UniqueOrBustChallenge = {
    _type: 'unique-or-bust-challenge',
    letter: 'M',
    categories: [...UNIQUE_BOARD],
    durationSeconds: 75,
    maximumPoints: 15,
    state: { ready: ['a', 'b'], order: ['a', 'b'], deadline: Date.now() + 60_000, locked: {} },
  }
  const table = await createTestTable({
    id: uniqueGameId('unique'),
    host: 'a',
    started: true,
    regions: ['europe'],
    difficulty: 'normal',
    tiles: [],
    players: { a: testSeat('a', 'round'), b: testSeat('b', 'round') },
    rounds: [{ groupChallenge: challenge, groupAnswers: {}, playerTurns: {} }],
  } as unknown as Game)
  tables.push(table)
  return table
}

const send = async (table: TestTable, playerId: string, data: Record<string, unknown>) => {
  const { subject, seq } = (await table.read()).players[playerId]!.cursor
  await table.send(playerId, { ...data, subject, seq } as ClientEventData)
}
const write = (table: TestTable, category: string, id: string, playerId = 'a') =>
  send(table, playerId, { event: 'submit-unique-answer', category, id })
const sheetOf = async (table: TestTable, playerId = 'a') => {
  await send(table, playerId, { event: 'fetch-unique-sheet', round: 0 })
  return table.emits.filter(emit => emit.event === 'unique-sheet').at(-1)
}
const locked = async (table: TestTable) => {
  const challenge = (await table.read()).rounds[0]!.groupChallenge as UniqueOrBustChallenge
  return challenge.state.locked
}

beforeAll(warmDeferredModules, 60_000)
afterEach(() => {
  dropArmedTimersForTests()
  for (const table of tables) table.dispose()
  tables = []
})

describe('Unique or Bust answers', () => {
  it('takes an answer from outside the board', async () => {
    const table = await open()
    await write(table, 'country', 'MX')
    expect(await locked(table)).toEqual({ a: ['country'] })
  })

  it('lets a seat change its answer, without telling the room', async () => {
    const table = await open()
    await write(table, 'country', 'MX')
    const before = table.emits.filter(emit => emit.event !== 'ack').length
    await write(table, 'country', 'MN')
    expect(table.emits.filter(emit => emit.event !== 'ack').length).toBe(before)
    expect(await locked(table)).toEqual({ a: ['country'] })
    expect((await sheetOf(table))?.payload).toMatchObject({ picks: { country: 'MN' } })
  })

  it('refuses one word in two blanks', async () => {
    const table = await open()
    await write(table, 'country', 'MC')
    await write(table, 'capital', 'MC')
    expect(await locked(table)).toEqual({ a: ['country'] })
  })

  it('hands a sheet back to its own seat alone', async () => {
    const table = await open()
    await write(table, 'country', 'MX')
    await write(table, 'country', 'MN', 'b')
    const sheet = await sheetOf(table)
    expect(sheet).toMatchObject({
      target: { playerId: 'a' },
      payload: { round: 0, picks: { country: 'MX' } },
    })
    expect(JSON.stringify(sheet)).not.toContain('MN')
    expect(JSON.stringify(await locked(table))).not.toContain('MX')
  })
})
