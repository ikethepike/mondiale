import { describe, expect, it } from 'vitest'
import { resolveUnLocation } from './un-names'

describe('resolveUnLocation', () => {
  it('reads a renamed country under both names', () => {
    expect(resolveUnLocation('Nauru')).toBe('NR')
    expect(resolveUnLocation('Naoero')).toBe('NR')
  })
})
