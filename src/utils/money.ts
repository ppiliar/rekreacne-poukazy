import type { ApprovalStatus, NumericInput } from '../types/models'
import { formatDecimal, parseDecimal } from './numberFormat'

export const FULL_ANNUAL_LIMIT = 275
export const FULL_ANNUAL_LIMIT_CENTS = 27500
export const MAX_PREPLATENIE = FULL_ANNUAL_LIMIT
export const MAX_PREPLATENIE_CENTS = FULL_ANNUAL_LIMIT_CENTS
export const PREPLATENIE_RATE_PERCENT = 55

export function toCents(value: NumericInput): number {
  const parsed = parseDecimal(value)
  if (!Number.isFinite(parsed)) return 0
  return Math.round(parsed * 100)
}

export function fromCents(cents: number): number {
  if (!Number.isFinite(cents)) return 0
  return cents / 100
}

export function normalizeUvazokPercent(uvazokPercent?: number | null): number {
  if (
    uvazokPercent === null ||
    uvazokPercent === undefined ||
    !Number.isFinite(uvazokPercent) ||
    uvazokPercent <= 0
  ) {
    return 100
  }
  const bps = Math.min(10000, Math.max(1, Math.round(uvazokPercent * 100)))
  return bps / 100
}

export function computeAnnualLimitCents(uvazokPercent?: number | null): number {
  const bps = Math.min(
    10000,
    Math.max(1, Math.round(normalizeUvazokPercent(uvazokPercent) * 100))
  )
  return Math.floor((FULL_ANNUAL_LIMIT_CENTS * bps + 9999) / 10000)
}

export function computeAnnualLimit(uvazokPercent?: number | null): number {
  return computeAnnualLimitCents(uvazokPercent) / 100
}

export function formatUvazokPercent(uvazokPercent?: number | null): string {
  const normalized = normalizeUvazokPercent(uvazokPercent)
  return `${formatDecimal(normalized, 0, 2)} %`
}

export function computePreplatene(
  suma: NumericInput,
  existingApprovedSum: NumericInput,
  schvalene: ApprovalStatus | string,
  uvazokPercent?: number | null
): number {
  if (schvalene === 'Zamietnuté') return 0

  const sumaCents = toCents(suma)
  if (sumaCents <= 0) return 0

  const requestedCents = Math.floor((sumaCents * PREPLATENIE_RATE_PERCENT + 50) / 100)
  const existingCents = Math.max(0, toCents(existingApprovedSum))
  const annualLimitCents = computeAnnualLimitCents(uvazokPercent)
  const remainingCents = Math.max(0, annualLimitCents - existingCents)
  return fromCents(Math.min(requestedCents, remainingCents))
}
