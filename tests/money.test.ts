import { describe, expect, test } from 'vitest'
import {
  FULL_ANNUAL_LIMIT,
  FULL_ANNUAL_LIMIT_CENTS,
  computeAnnualLimit,
  computeAnnualLimitCents,
  computePreplatene,
  formatUvazokPercent,
  fromCents,
  normalizeUvazokPercent,
  toCents
} from '../src/utils/money'

describe('money', () => {
  test('toCents and fromCents convert cleanly', () => {
    expect(toCents('19,99')).toBe(1999)
    expect(toCents('1,234.56')).toBe(123456)
    expect(fromCents(1999)).toBe(19.99)
  })

  test('normalizeUvazokPercent defaults nullish/non-positive to 100 and clamps to 0.01..100', () => {
    expect(normalizeUvazokPercent(undefined)).toBe(100)
    expect(normalizeUvazokPercent(null)).toBe(100)
    expect(normalizeUvazokPercent(Number.NaN)).toBe(100)
    expect(normalizeUvazokPercent(0)).toBe(100)
    expect(normalizeUvazokPercent(-25)).toBe(100)
    expect(normalizeUvazokPercent(0.001)).toBe(0.01)
    expect(normalizeUvazokPercent(150)).toBe(100)
    expect(normalizeUvazokPercent(33.334)).toBe(33.33)
    expect(normalizeUvazokPercent(62.5)).toBe(62.5)
  })

  test('computeAnnualLimit and computeAnnualLimitCents apply exact Slovak ceiling rounding to nearest cent', () => {
    expect(FULL_ANNUAL_LIMIT).toBe(275)
    expect(FULL_ANNUAL_LIMIT_CENTS).toBe(27500)

    expect(computeAnnualLimitCents(100)).toBe(27500)
    expect(computeAnnualLimit(100)).toBe(275)
    expect(computeAnnualLimit(null)).toBe(275)
    expect(computeAnnualLimit(undefined)).toBe(275)

    expect(computeAnnualLimitCents(75)).toBe(20625)
    expect(computeAnnualLimit(75)).toBe(206.25)

    expect(computeAnnualLimitCents(50)).toBe(13750)
    expect(computeAnnualLimit(50)).toBe(137.5)

    // 275 * 0.3333 = 91.6575 -> ceiling to nearest eurocent = 91.66
    expect(computeAnnualLimitCents(33.33)).toBe(9166)
    expect(computeAnnualLimit(33.33)).toBe(91.66)

    // 275 * 0.0001 = 0.0275 -> ceiling = 0.03
    expect(computeAnnualLimitCents(0.01)).toBe(3)
    expect(computeAnnualLimit(0.01)).toBe(0.03)
  })

  test('formatUvazokPercent formats with Slovak comma and trims trailing zeros', () => {
    expect(formatUvazokPercent(100)).toBe('100 %')
    expect(formatUvazokPercent(50)).toBe('50 %')
    expect(formatUvazokPercent(62.5)).toBe('62,5 %')
    expect(formatUvazokPercent(33.33)).toBe('33,33 %')
    expect(formatUvazokPercent(null)).toBe('100 %')
  })

  test('computePreplatene matches Rust exact cent 55% rounding and full or pro-rated annual cap', () => {
    expect(computePreplatene(2.3, 0, 'Schválené')).toBe(1.27)
    expect(computePreplatene(100, 200, 'Čakajúce')).toBe(55)
    expect(computePreplatene(1000, 200, 'Schválené')).toBe(75)
    expect(computePreplatene(100, 0, 'Zamietnuté')).toBe(0)
    expect(computePreplatene(100, 275, 'Schválené')).toBe(0)

    // Part-time 50% -> annual cap 137.50 €
    expect(computePreplatene(500, 0, 'Schválené', 50)).toBe(137.5)
    expect(computePreplatene(100, 100, 'Schválené', 50)).toBe(37.5)
    expect(computePreplatene(100, 137.5, 'Schválené', 50)).toBe(0)

    // Part-time 33.33% -> annual cap 91.66 €
    expect(computePreplatene(200, 0, 'Schválené', 33.33)).toBe(91.66)
  })
})
