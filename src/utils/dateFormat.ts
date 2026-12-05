import type { DateInput } from '../types/models'

function buildLocalDate(year: number, month: number, day: number): Date | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null

  const date = new Date(year, month - 1, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null
  }
  return date
}

/**
 * Parses a date string or Date into a local Date object for DatePicker and formatting.
 * Handles YYYY-MM-DD (with optional time suffix), DD.MM.YYYY, DD/MM/YYYY, or '-' (empty).
 */
export function parseDate(dateStr: DateInput): Date | null {
  if (!dateStr || dateStr === '-') return null

  if (dateStr instanceof Date) {
    if (Number.isNaN(dateStr.getTime())) return null
    return buildLocalDate(dateStr.getFullYear(), dateStr.getMonth() + 1, dateStr.getDate())
  }

  if (typeof dateStr !== 'string') return null

  let trimmed = dateStr.trim()
  if (!trimmed || trimmed === '-') return null

  // Handle ISO timestamp strings like "2025-02-03T10:11:12Z" or "2025-02-03 08:00:00"
  if (/^\d{4}-\d{1,2}-\d{1,2}[T\s]/.test(trimmed)) {
    trimmed = trimmed.split(/[T\s]/)[0]
  }

  const dotMatch = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
  if (dotMatch) {
    return buildLocalDate(
      Number.parseInt(dotMatch[3], 10),
      Number.parseInt(dotMatch[2], 10),
      Number.parseInt(dotMatch[1], 10)
    )
  }

  const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (slashMatch) {
    return buildLocalDate(
      Number.parseInt(slashMatch[3], 10),
      Number.parseInt(slashMatch[2], 10),
      Number.parseInt(slashMatch[1], 10)
    )
  }

  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (isoMatch) {
    return buildLocalDate(
      Number.parseInt(isoMatch[1], 10),
      Number.parseInt(isoMatch[2], 10),
      Number.parseInt(isoMatch[3], 10)
    )
  }

  return null
}

/**
 * Formats a Date object or date string into ISO string (YYYY-MM-DD).
 */
export function formatDate(dateValue: DateInput): string | null {
  if (!dateValue) return null

  const date = parseDate(dateValue)
  if (!date) return null

  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Formats a date value for display in Slovak format (DD.MM.YYYY).
 */
export function formatDateDisplay(dateValue: DateInput): string {
  if (!dateValue || dateValue === '-') return '-'

  const date = parseDate(dateValue)
  if (!date) return '-'

  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = date.getFullYear()
  return `${day}.${month}.${year}`
}

/**
 * Formats a date range for compact display (e.g., "01.12. – 31.12.2025")
 */
export function formatDateRange(dateFrom: DateInput, dateTo: DateInput): string {
  const from = parseDate(dateFrom)
  const to = parseDate(dateTo)

  if (!from && !to) return '-'
  if (!from) return formatDateDisplay(to)
  if (!to) return formatDateDisplay(from)

  const fromDay = String(from.getDate()).padStart(2, '0')
  const fromMonth = String(from.getMonth() + 1).padStart(2, '0')
  const fromYear = from.getFullYear()

  const toDay = String(to.getDate()).padStart(2, '0')
  const toMonth = String(to.getMonth() + 1).padStart(2, '0')
  const toYear = to.getFullYear()

  // Same year - compact format
  if (fromYear === toYear) {
    // Same month too
    if (fromMonth === toMonth) {
      return `${fromDay}. – ${toDay}.${toMonth}.${toYear}`
    }
    return `${fromDay}.${fromMonth}. – ${toDay}.${toMonth}.${toYear}`
  }

  // Different years - full format
  return `${fromDay}.${fromMonth}.${fromYear} – ${toDay}.${toMonth}.${toYear}`
}
