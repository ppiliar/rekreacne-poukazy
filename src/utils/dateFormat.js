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
