import { describe, expect, test } from 'vitest'
import { computePreplatene, fromCents, round2, toCents } from '../src/utils/money'

describe('money', () => {
  test('round2 handles scientific notation and negative values without NaN', () => {
    expect(round2(1e-7)).toBe(0)
    expect(round2(275 - 274.99999999999994)).toBe(0)
    expect(round2(1.005)).toBe(1.01)
    expect(round2(-1.005)).toBe(-1.01)
    expect(round2(NaN)).toBe(0)
  })

  test('toCents and fromCents convert cleanly', () => {
    expect(toCents('19,99')).toBe(1999)
    expect(fromCents(1999)).toBe(19.99)
  })

  test('computePreplatene matches Rust exact cent 55% rounding and €275 cap', () => {
    expect(computePreplatene(2.3, 0, 'Schválené')).toBe(1.27)
    expect(computePreplatene(100, 200, 'Čakajúce')).toBe(55)
    expect(computePreplatene(1000, 200, 'Schválené')).toBe(75)
    expect(computePreplatene(100, 0, 'Zamietnuté')).toBe(0)
    expect(computePreplatene(100, 275, 'Schválené')).toBe(0)
  })
})
