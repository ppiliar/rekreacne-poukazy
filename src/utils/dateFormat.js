/**
 * Parses a date string into a Date object for DatePicker component
 * Handles multiple formats: YYYY-MM-DD, DD.MM.YYYY, or '-' (empty)
 * @param {string} dateStr - The date string to parse
 * @returns {Date|null} - Date object or null if invalid/empty
 */
export function parseDate(dateStr) {
  if (!dateStr || dateStr === '-') return null
  
  // Handle DD.MM.YYYY format
  const match = dateStr.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
  if (match) {
    const [, day, month, year] = match
    return new Date(year, month - 1, day)
  }
  
  // Try ISO format or other standard formats
  const d = new Date(dateStr)
  return Number.isNaN(d.getTime()) ? null : d
}

/**
 * Formats a Date object or date value into ISO string (YYYY-MM-DD)
 * @param {Date|string|null} dateValue - The date to format
 * @returns {string|null} - ISO date string or null if invalid/empty
 */
export function formatDate(dateValue) {
  if (!dateValue) return null

  const date = dateValue instanceof Date ? dateValue : new Date(dateValue)
  if (Number.isNaN(date.getTime())) return null

  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Formats a date string for display in Slovak format (DD.MM.YYYY)
 * @param {string|Date|null} dateValue - The date to format (ISO or Date object)
 * @returns {string} - Slovak format date string or '-' if invalid/empty
 */
export function formatDateDisplay(dateValue) {
  if (!dateValue || dateValue === '-') return '-'

  let date
  if (dateValue instanceof Date) {
    date = dateValue
  } else if (typeof dateValue === 'string') {
    // Already in DD.MM.YYYY format
    if (/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(dateValue)) return dateValue
    date = new Date(dateValue)
  } else {
    return '-'
  }

  if (Number.isNaN(date.getTime())) return '-'

  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = date.getFullYear()
  return `${day}.${month}.${year}`
}

/**
 * Formats a date range for compact display (e.g., "01.12. – 31.12.2025")
 * @param {string} dateFrom - Start date
 * @param {string} dateTo - End date
 * @returns {string} - Formatted range or single date
 */
export function formatDateRange(dateFrom, dateTo) {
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
