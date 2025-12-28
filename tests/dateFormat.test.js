import { describe, expect, test } from 'vitest'
import { parseDate, formatDate, formatDateDisplay, formatDateRange } from '../src/utils/dateFormat'

describe('dateFormat', () => {
  describe('parseDate', () => {
    test('returns null for empty or dash values', () => {
      expect(parseDate('')).toBe(null)
      expect(parseDate('-')).toBe(null)
      expect(parseDate(null)).toBe(null)
      expect(parseDate(undefined)).toBe(null)
    })

    test('parses DD.MM.YYYY format correctly', () => {
      const result = parseDate('25.12.2024')
      expect(result).toBeInstanceOf(Date)
      expect(result.getFullYear()).toBe(2024)
      expect(result.getMonth()).toBe(11) // December is month 11
      expect(result.getDate()).toBe(25)
    })

    test('parses single-digit days and months in DD.MM.YYYY format', () => {
      const result = parseDate('5.3.2024')
      expect(result).toBeInstanceOf(Date)
      expect(result.getFullYear()).toBe(2024)
      expect(result.getMonth()).toBe(2) // March is month 2
      expect(result.getDate()).toBe(5)
    })

    test('parses ISO format (YYYY-MM-DD) correctly', () => {
      const result = parseDate('2024-12-25')
      expect(result).toBeInstanceOf(Date)
      expect(result.getFullYear()).toBe(2024)
      expect(result.getMonth()).toBe(11)
      expect(result.getDate()).toBe(25)
    })

    test('returns null for invalid date strings', () => {
      expect(parseDate('invalid')).toBe(null)
      expect(parseDate('not-a-date')).toBe(null)
    })
  })

  describe('formatDate', () => {
    test('returns null for empty or null values', () => {
      expect(formatDate(null)).toBe(null)
      expect(formatDate(undefined)).toBe(null)
      expect(formatDate('')).toBe(null)
    })

    test('formats Date object to ISO string (YYYY-MM-DD)', () => {
      const date = new Date(2024, 11, 25) // December 25, 2024
      expect(formatDate(date)).toBe('2024-12-25')
    })

    test('formats date with single-digit month and day correctly', () => {
      const date = new Date(2024, 2, 5) // March 5, 2024
      expect(formatDate(date)).toBe('2024-03-05')
    })

    test('formats date string to ISO format', () => {
      expect(formatDate('2024-12-25')).toBe('2024-12-25')
    })

    test('returns null for invalid date values', () => {
      expect(formatDate('invalid')).toBe(null)
      expect(formatDate(new Date('invalid'))).toBe(null)
    })
  })

  describe('roundtrip parsing and formatting', () => {
    test('DD.MM.YYYY -> Date -> YYYY-MM-DD', () => {
      const input = '25.12.2024'
      const parsed = parseDate(input)
      const formatted = formatDate(parsed)
      expect(formatted).toBe('2024-12-25')
    })

    test('YYYY-MM-DD -> Date -> YYYY-MM-DD', () => {
      const input = '2024-12-25'
      const parsed = parseDate(input)
      const formatted = formatDate(parsed)
      expect(formatted).toBe('2024-12-25')
    })
  })

  describe('formatDateDisplay', () => {
    test('returns dash for empty or null values', () => {
      expect(formatDateDisplay(null)).toBe('-')
      expect(formatDateDisplay(undefined)).toBe('-')
      expect(formatDateDisplay('')).toBe('-')
      expect(formatDateDisplay('-')).toBe('-')
    })

    test('formats ISO date string to Slovak format (DD.MM.YYYY)', () => {
      expect(formatDateDisplay('2024-12-25')).toBe('25.12.2024')
      expect(formatDateDisplay('2024-03-05')).toBe('05.03.2024')
    })

    test('formats Date object to Slovak format', () => {
      const date = new Date(2024, 11, 25)
      expect(formatDateDisplay(date)).toBe('25.12.2024')
    })

    test('returns existing DD.MM.YYYY format as-is', () => {
      expect(formatDateDisplay('25.12.2024')).toBe('25.12.2024')
      expect(formatDateDisplay('05.03.2024')).toBe('05.03.2024')
    })

    test('returns dash for invalid date', () => {
      expect(formatDateDisplay('invalid')).toBe('-')
    })
  })

  describe('formatDateRange', () => {
    test('returns dash when both dates are empty', () => {
      expect(formatDateRange('', '')).toBe('-')
      expect(formatDateRange(null, null)).toBe('-')
    })

    test('returns single date when only one is provided', () => {
      expect(formatDateRange('2024-12-25', '')).toBe('25.12.2024')
      expect(formatDateRange('', '2024-12-25')).toBe('25.12.2024')
    })

    test('formats same-year different-month range', () => {
      expect(formatDateRange('2024-11-01', '2024-12-31')).toBe('01.11. – 31.12.2024')
    })

    test('formats same-month range extra compactly', () => {
      expect(formatDateRange('2024-12-01', '2024-12-15')).toBe('01. – 15.12.2024')
    })

    test('formats cross-year range with full dates', () => {
      expect(formatDateRange('2024-12-01', '2025-01-31')).toBe('01.12.2024 – 31.01.2025')
    })
  })
})
