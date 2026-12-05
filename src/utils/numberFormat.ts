import type { NumericInput } from '../types/models'

export function parseDecimal(value: NumericInput): number {
  if (value === null || value === undefined || value === '') return 0
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0

  const raw = String(value).trim()
  if (!raw) return 0

  // Accept both Slovak ("1 234,56") and dot-decimal ("1234.56") inputs.
  // Remove common grouping separators (space / NBSP) and normalize decimal separator.
  let normalized = raw.replace(/[\s\u00A0]/g, '')

  if (normalized.includes(',')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.')
  } else {
    normalized = normalized.replace(/,/g, '')
  }

  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(normalized)) {
    return 0
  }

  const parsed = Number.parseFloat(normalized)
  return Number.isFinite(parsed) ? parsed : 0
}

export function formatDecimal(value: NumericInput, fractionDigits = 2): string {
  const numberValue = parseDecimal(value)
  return new Intl.NumberFormat('sk-SK', {
    useGrouping: false,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits
  }).format(numberValue)
}
