import type { NumericInput } from '../types/models'

const formatterCache = new Map<string, Intl.NumberFormat>()

function getFormatter(minFractionDigits: number, maxFractionDigits: number): Intl.NumberFormat {
  const key = `${minFractionDigits}:${maxFractionDigits}`
  let fmt = formatterCache.get(key)
  if (!fmt) {
    fmt = new Intl.NumberFormat('sk-SK', {
      useGrouping: false,
      minimumFractionDigits: minFractionDigits,
      maximumFractionDigits: maxFractionDigits
    })
    formatterCache.set(key, fmt)
  }
  return fmt
}

/**
 * Parses a decimal string or number into a finite number, or returns null when
 * empty or syntactically malformed.
 *
 * Supports:
 * - Slovak / EU style: "1 234,56", "1.234,56", "1234,56"
 * - English / dot-decimal style: "1,234.56", "1234.56"
 */
export function tryParseDecimal(value: NumericInput): number | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null

  const raw = String(value).trim()
  if (!raw) return null

  const compact = raw.replace(/[\s\u00A0]/g, '')
  if (!compact) return null

  const signMatch = compact.match(/^[+-]/)
  const sign = signMatch ? signMatch[0] : ''
  const body = sign ? compact.slice(1) : compact

  if (!body) return null

  const hasDot = body.includes('.')
  const hasComma = body.includes(',')

  let normalizedBody: string

  if (hasDot && hasComma) {
    const lastDot = body.lastIndexOf('.')
    const lastComma = body.lastIndexOf(',')

    if (lastComma > lastDot) {
      // Slovak / EU style: dots are thousands separators, comma is decimal separator (e.g. 1.234,56)
      const commaParts = body.split(',')
      if (commaParts.length !== 2) return null
      const [intPart, fracPart] = commaParts
      if (!/^\d{1,3}(\.\d{3})+$/.test(intPart) || !/^\d*$/.test(fracPart)) return null
      normalizedBody = `${intPart.replace(/\./g, '')}${fracPart ? `.${fracPart}` : ''}`
    } else {
      // English style: commas are thousands separators, dot is decimal separator (e.g. 1,234.56)
      const dotParts = body.split('.')
      if (dotParts.length !== 2) return null
      const [intPart, fracPart] = dotParts
      if (!/^\d{1,3}(,\d{3})+$/.test(intPart) || !/^\d*$/.test(fracPart)) return null
      normalizedBody = `${intPart.replace(/,/g, '')}${fracPart ? `.${fracPart}` : ''}`
    }
  } else if (hasComma) {
    const commaParts = body.split(',')
    if (commaParts.length !== 2) return null
    normalizedBody = `${commaParts[0]}.${commaParts[1]}`
  } else if (hasDot) {
    const dotParts = body.split('.')
    if (dotParts.length !== 2) return null
    normalizedBody = body
  } else {
    normalizedBody = body
  }

  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(normalizedBody)) {
    return null
  }

  const parsed = Number.parseFloat(`${sign}${normalizedBody}`)
  return Number.isFinite(parsed) ? parsed : null
}

export function parseDecimal(value: NumericInput): number {
  return tryParseDecimal(value) ?? 0
}

export function formatDecimal(
  value: NumericInput,
  minFractionDigits = 2,
  maxFractionDigits = minFractionDigits
): string {
  const numberValue = parseDecimal(value)
  const safeMin = Math.max(0, Math.min(20, minFractionDigits))
  const safeMax = Math.max(safeMin, Math.min(20, maxFractionDigits))
  return getFormatter(safeMin, safeMax).format(numberValue)
}
