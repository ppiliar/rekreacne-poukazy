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

    test('parses DD.MM.YYYY, Slovak spaced DD. MM. YYYY, and DD/MM/YYYY formats correctly', () => {
      const dot = parseDate('25.12.2024')!
      expect(dot).toBeInstanceOf(Date)
      expect(dot.getFullYear()).toBe(2024)
      expect(dot.getMonth()).toBe(11)
      expect(dot.getDate()).toBe(25)

      const spaced = parseDate('15. 03. 2025')!
      expect(spaced).toBeInstanceOf(Date)
      expect(spaced.getFullYear()).toBe(2025)
      expect(spaced.getMonth()).toBe(2)
      expect(spaced.getDate()).toBe(15)

      const spacedSingle = parseDate('5. 2. 2025')!
      expect(spacedSingle).toBeInstanceOf(Date)
      expect(spacedSingle.getFullYear()).toBe(2025)
      expect(spacedSingle.getMonth()).toBe(1)
      expect(spacedSingle.getDate()).toBe(5)

      const slash = parseDate('15/02/2025')!
      expect(slash).toBeInstanceOf(Date)
      expect(slash.getFullYear()).toBe(2025)
      expect(slash.getMonth()).toBe(1)
      expect(slash.getDate()).toBe(15)
    })

    test('parses single-digit days and months in DD.MM.YYYY format', () => {
      const result = parseDate('5.3.2024')!
      expect(result).toBeInstanceOf(Date)
      expect(result.getFullYear()).toBe(2024)
      expect(result.getMonth()).toBe(2)
      expect(result.getDate()).toBe(5)
    })

    test('parses ISO format (YYYY-MM-DD) and ISO timestamps in local time without UTC shift', () => {
      const result = parseDate('2024-12-25')!
      expect(result).toBeInstanceOf(Date)
      expect(result.getFullYear()).toBe(2024)
      expect(result.getMonth()).toBe(11)
      expect(result.getDate()).toBe(25)
      expect(result.getHours()).toBe(0)

      const ts = parseDate('2025-02-03T10:11:12Z')!
      expect(ts).toBeInstanceOf(Date)
      expect(ts.getFullYear()).toBe(2025)
      expect(ts.getMonth()).toBe(1)
      expect(ts.getDate()).toBe(3)
    })

    test('rejects invalid calendar dates and leap-year mistakes', () => {
      expect(parseDate('31.02.2025')).toBe(null)
      expect(parseDate('2025-02-29')).toBe(null)
      expect(parseDate('2024-02-29')).toBeInstanceOf(Date)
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
      const date = new Date(2024, 11, 25)
      expect(formatDate(date)).toBe('2024-12-25')
    })

    test('formats date with single-digit month and day correctly', () => {
      const date = new Date(2024, 2, 5)
      expect(formatDate(date)).toBe('2024-03-05')
    })

    test('formats date strings to ISO format', () => {
      expect(formatDate('2024-12-25')).toBe('2024-12-25')
      expect(formatDate('5.3.2024')).toBe('2024-03-05')
      expect(formatDate('5. 3. 2024')).toBe('2024-03-05')
    })

    test('returns null for invalid date values', () => {
      expect(formatDate('invalid')).toBe(null)
      expect(formatDate('31.02.2025')).toBe(null)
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

    test('normalizes single-digit DD.MM.YYYY format to padded DD.MM.YYYY', () => {
      expect(formatDateDisplay('25.12.2024')).toBe('25.12.2024')
      expect(formatDateDisplay('5.3.2024')).toBe('05.03.2024')
    })

    test('returns dash for invalid date', () => {
      expect(formatDateDisplay('invalid')).toBe('-')
      expect(formatDateDisplay('31.02.2025')).toBe('-')
    })
  })

  describe('formatDateRange', () => {
    test('returns dash when both dates are empty', () => {
      expect(formatDateRange('', '')).toBe('-')
      expect(formatDateRange(null, null)).toBe('-')
    })

    test('returns prefixed date when only one side is provided', () => {
      expect(formatDateRange('2024-12-25', '')).toBe('od 25.12.2024')
      expect(formatDateRange('', '2024-12-25')).toBe('do 25.12.2024')
    })

    test('formats same-day range as single date', () => {
      expect(formatDateRange('2025-07-10', '2025-07-10')).toBe('10.07.2025')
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
