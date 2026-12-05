import { describe, expect, test } from 'vitest'
import { formatDecimal, parseDecimal } from '../src/utils/numberFormat'

describe('numberFormat', () => {
  test('parseDecimal handles Slovak comma and spaces', () => {
    expect(parseDecimal('1 234,56')).toBeCloseTo(1234.56)
    expect(parseDecimal('1234,56')).toBeCloseTo(1234.56)
  })

  test('parseDecimal handles dot decimals', () => {
    expect(parseDecimal('1234.56')).toBeCloseTo(1234.56)
  })

  test('parseDecimal returns 0 for empty or malformed strings', () => {
    expect(parseDecimal('')).toBe(0)
    expect(parseDecimal(null)).toBe(0)
    expect(parseDecimal(undefined)).toBe(0)
    expect(parseDecimal('abc')).toBe(0)
    expect(parseDecimal('123abc')).toBe(0)
    expect(parseDecimal('1,2,3')).toBe(0)
  })

  test('formatDecimal formats with sk-SK decimal comma, no grouping', () => {
    expect(formatDecimal(1.2)).toBe('1,20')
    expect(formatDecimal('1234.5')).toBe('1234,50')
  })
})
