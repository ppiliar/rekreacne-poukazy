import { describe, expect, test } from 'vitest'
import { formatDecimal, parseDecimal, tryParseDecimal } from '../src/utils/numberFormat'

describe('numberFormat', () => {
  test('parseDecimal handles Slovak comma, dot thousands, and spaces', () => {
    expect(parseDecimal('1 234,56')).toBeCloseTo(1234.56)
    expect(parseDecimal('1.234,56')).toBeCloseTo(1234.56)
    expect(parseDecimal('1234,56')).toBeCloseTo(1234.56)
  })

  test('parseDecimal handles English dot decimals and comma thousands', () => {
    expect(parseDecimal('1234.56')).toBeCloseTo(1234.56)
    expect(parseDecimal('1,234.56')).toBeCloseTo(1234.56)
  })

  test('tryParseDecimal distinguishes valid zero from malformed strings', () => {
    expect(tryParseDecimal('0')).toBe(0)
    expect(tryParseDecimal('0,00')).toBe(0)
    expect(tryParseDecimal('')).toBeNull()
    expect(tryParseDecimal('abc')).toBeNull()
    expect(tryParseDecimal('2025a')).toBeNull()
    expect(tryParseDecimal('1,2,3')).toBeNull()
    expect(tryParseDecimal('1.2.3')).toBeNull()
    expect(tryParseDecimal('1,23.45')).toBeNull()
  })

  test('parseDecimal returns 0 for empty or malformed strings', () => {
    expect(parseDecimal('')).toBe(0)
    expect(parseDecimal(null)).toBe(0)
    expect(parseDecimal(undefined)).toBe(0)
    expect(parseDecimal('abc')).toBe(0)
    expect(parseDecimal('123abc')).toBe(0)
    expect(parseDecimal('1,2,3')).toBe(0)
  })

  test('formatDecimal formats with sk-SK decimal comma, no grouping, and supports min/max fraction digits', () => {
    expect(formatDecimal(1.2)).toBe('1,20')
    expect(formatDecimal('1234.5')).toBe('1234,50')
    expect(formatDecimal(12.5, 0, 2)).toBe('12,5')
    expect(formatDecimal(2025, 0, 0)).toBe('2025')
  })
})
